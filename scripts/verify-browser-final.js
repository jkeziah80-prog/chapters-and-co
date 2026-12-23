import { createDecipheriv } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(join(projectRoot, 'package.json'))
const dotenv = require('dotenv')
dotenv.config({ path: `${projectRoot}/.env` })

const credentialBundlePath = process.argv[2]
const appUrl = process.env.BROWSER_TEST_URL || 'http://127.0.0.1:5173'
const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const userDataDir = mkdtempSync(join(tmpdir(), 'chco-final-browser-'))
const debugPort = 9236

function result(label, passed) {
  process.stdout.write(`${passed ? 'PASS' : 'FAIL'} ${label}\n`)
  if (!passed) process.exitCode = 1
}

function getMemberCredentials() {
  if (!credentialBundlePath) throw new Error('Encrypted demo credential bundle path is required.')
  const key = Buffer.from(process.env.MEMBER_CREDENTIAL_BUNDLE_KEY || '', 'base64url')
  if (key.length !== 32) throw new Error('Credential bundle key is not configured.')
  const envelope = JSON.parse(readFileSync(credentialBundlePath, 'utf8'))
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64url'))
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64url')),
    decipher.final(),
  ])
  return JSON.parse(plaintext.toString('utf8')).credentials
}

const pending = new Map()
const consoleErrors = []
const httpErrors = []
let socket
let commandId = 0

function command(method, params = {}) {
  const id = ++commandId
  socket.send(JSON.stringify({ id, method, params }))
  return new Promise((resolveCommand, rejectCommand) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      rejectCommand(new Error(`Browser command timed out: ${method}`))
    }, 30000)
    pending.set(id, { method, resolve: resolveCommand, reject: rejectCommand, timer })
  })
}

function attachSocketHandlers() {
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      const item = pending.get(message.id)
      pending.delete(message.id)
      clearTimeout(item.timer)
      if (message.error) item.reject(new Error(`Browser protocol error during ${item.method}: ${message.error.code} ${message.error.message || ''}`))
      else item.resolve(message.result)
      return
    }
    if (message.method === 'Runtime.exceptionThrown') consoleErrors.push(message.params.exceptionDetails.text || 'runtime exception')
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error'
      && !/failed to load resource: the server responded with a status of 401/i.test(message.params.entry.text || '')) {
      consoleErrors.push(message.params.entry.text || 'console error')
    }
    if (message.method === 'Network.responseReceived') {
      const { response } = message.params
      const expectedInitialMemberCheck = response.url.includes('/api/member/me') && response.status === 401
      if (response.status >= 400 && !expectedInitialMemberCheck) httpErrors.push(`${response.status} ${new URL(response.url).pathname}`)
    }
  })
}

async function evaluate(expression) {
  const response = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (response.exceptionDetails) throw new Error('Frontend JavaScript evaluation failed.')
  return response.result.value
}

async function waitFor(expression, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return
    await new Promise((resolveWait) => setTimeout(resolveWait, 250))
  }
  throw new Error(`Browser UI did not reach expected state: ${label}`)
}

async function setInput(selector, value) {
  const expression = `(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element) return false; const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(element, ${JSON.stringify(value)}); element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`
  if (!await evaluate(expression)) throw new Error('Expected input was not found.')
}

async function clickButton(text) {
  const expression = `(() => { const button = [...document.querySelectorAll('button')].find((item) => item.innerText.trim().includes(${JSON.stringify(text)}) || item.getAttribute('aria-label') === ${JSON.stringify(text)}); if (!button || button.disabled) return false; button.click(); return true; })()`
  if (!await evaluate(expression)) throw new Error('Expected button was not available.')
}

async function openNav(text) {
  const expression = `(() => { const button = [...document.querySelectorAll('.nav-item')].find((item) => item.innerText.trim().includes(${JSON.stringify(text)})); if (!button) return false; button.click(); return true; })()`
  if (!await evaluate(expression)) throw new Error('Expected dashboard navigation item was not found.')
}

async function main() {
  const credentials = getMemberCredentials()
  const [member, librarianLookupMember] = credentials
  if (!process.env.LIBRARIAN_API_TOKEN) throw new Error('Librarian token is not configured.')
  const browser = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
    '--disable-background-networking', '--disable-extensions',
    `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDataDir}`, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' })

  try {
    let version
    for (let attempt = 0; attempt < 80; attempt += 1) {
      try {
        version = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json()
        break
      } catch {
        await new Promise((resolveWait) => setTimeout(resolveWait, 250))
      }
    }
    if (!version) throw new Error('Isolated browser did not start.')
    const targetResponse = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(appUrl)}`, { method: 'PUT' })
    const target = await targetResponse.json()
    socket = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolveOpen, rejectOpen) => {
      socket.addEventListener('open', resolveOpen, { once: true })
      socket.addEventListener('error', rejectOpen, { once: true })
    })
    attachSocketHandlers()
    await command('Runtime.enable')
    await command('Page.enable')
    await command('Network.enable')
    await command('Log.enable')

    await command('Page.navigate', { url: appUrl })
    await waitFor("document.querySelector('#member-number') !== null", 'welcome page')
    result('welcome page loads in browser', true)

    await setInput('#member-number', member.memberNumber)
    await setInput('#member-password', member.password)
    await clickButton('Enter your library')
    await waitFor("document.body.innerText.includes('LIVE MEMBER DATA') && Boolean(document.querySelector('.side-nav'))", 'member dashboard')
    await waitFor("document.body.innerText.includes('CURRENTLY ON LOAN')", 'member dashboard data')
    result('member login and dashboard load', true)

    await openNav('My borrowing')
    await waitFor("document.body.innerText.includes('Borrowing history') && document.querySelectorAll('.data-table tbody tr').length > 0", 'member borrowing history')
    result('member borrowing history page loads', true)

    const firstBook = await evaluate("(async () => { const response = await fetch('/api/books?limit=1&offset=0'); const payload = await response.json(); return payload.data?.[0]?.title || null; })()")
    if (!firstBook) throw new Error('Live catalogue did not return a book for browser verification.')
    await setInput('input[aria-label="Search books"]', firstBook)
    await waitFor(`document.querySelectorAll('.book-card h3').length > 0 && document.querySelector('.book-card h3').innerText === ${JSON.stringify(firstBook)}`, 'member catalogue search')
    result('member live catalogue search and availability cards load', true)

    await openNav('Reading assistant')
    await waitFor("document.querySelector('[aria-label=\"Message the library assistant\"]') !== null", 'member chatbot')
    await setInput('[aria-label="Message the library assistant"]', `Is ${firstBook} available?`)
    await clickButton('Send message')
    await waitFor("[...document.querySelectorAll('.message-source')].some((item) => item.innerText.includes('Live database checked'))", 'member live chatbot response', 90000)
    result('member chatbot returns a Gemini answer checked against Neon', true)

    await clickButton('Switch workspace')
    await waitFor("document.querySelector('#member-number') !== null", 'sign out to welcome')
    await clickButton("I'm a librarian")
    await setInput('#librarian-token', process.env.LIBRARIAN_API_TOKEN)
    await clickButton('Enter your library')
    await waitFor("document.body.innerText.includes('LIVE LIBRARY DATA') && document.querySelectorAll('.stat-card').length === 4", 'librarian dashboard')
    const dashboard = await evaluate(`(async () => { const response = await fetch('/api/librarian/dashboard', { headers: { authorization: 'Bearer ' + ${JSON.stringify(process.env.LIBRARIAN_API_TOKEN)} } }); return response.ok ? (await response.json()).data : null; })()`)
    if (!dashboard) throw new Error('Librarian dashboard API did not return live data.')
    await waitFor(`(() => { const text = [...document.querySelectorAll('.stat-card')].map((card) => card.innerText).join(' | '); const values = ${JSON.stringify([dashboard.total_books, dashboard.registered_copies, dashboard.total_members, dashboard.current_loans, dashboard.overdue_count].map((value) => [String(value), Number(value).toLocaleString()]))}; return values.every((variants) => variants.some((value) => text.includes(value))); })()`, 'dashboard metrics to match live response')
    result('librarian login and live dashboard metrics load', true)

    await openNav('Book collection')
    await waitFor("document.body.innerText.includes('The collection.') && document.querySelectorAll('.book-card').length > 0", 'librarian catalogue')
    result('librarian catalogue page loads', true)

    await openNav('Members')
    await waitFor("document.querySelector('[aria-label=\"Search members\"]') !== null", 'librarian member directory')
    await setInput('[aria-label="Search members"]', librarianLookupMember.memberNumber)
    await waitFor(`document.body.innerText.includes(${JSON.stringify(librarianLookupMember.memberNumber)})`, 'librarian member lookup')
    await clickButton('View history')
    await waitFor("document.body.innerText.includes('MEMBER HISTORY') && document.querySelectorAll('.data-table tbody tr').length > 0", 'librarian member history')
    result('librarian member lookup and history load', true)

    await openNav('Borrowing activity')
    await waitFor("document.body.innerText.includes('Overdue loans') && document.querySelectorAll('.data-table tbody tr').length > 0", 'librarian overdue activity')
    result('librarian overdue activity page loads', true)

    await openNav('Library assistant')
    await waitFor("document.querySelector('[aria-label=\"Message the library assistant\"]') !== null", 'librarian chatbot')
    await setInput('[aria-label="Message the library assistant"]', `Check the live availability of ${firstBook}.`)
    await clickButton('Send message')
    await waitFor("[...document.querySelectorAll('.message-source')].some((item) => item.innerText.includes('Live database checked'))", 'librarian live chatbot response', 90000)
    result('librarian chatbot returns a Gemini answer checked against Neon', true)

    result('browser console has no errors', consoleErrors.length === 0)
    result('browser network has no unexpected HTTP errors', httpErrors.length === 0)
    if (consoleErrors.length || httpErrors.length) process.stdout.write(`Browser diagnostics: console=${consoleErrors.slice(0, 5).join(' | ') || 'none'}, http=${httpErrors.slice(0, 5).join(' | ') || 'none'}\n`)
  } finally {
    try { if (socket?.readyState === WebSocket.OPEN) await command('Browser.close') } catch {}
    try { socket?.close() } catch {}
    try { browser.kill() } catch {}
    // Chrome may retain child processes briefly on Windows. Keep its isolated
    // temporary profile rather than deleting files that may still be in use.
  }
}

main().catch((error) => {
  process.stderr.write(`Browser verification failed: ${error.message}\n`)
  process.exitCode = 1
})
