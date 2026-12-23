import 'dotenv/config'
import { createDecipheriv } from 'node:crypto'
import { readFileSync } from 'node:fs'
import pg from 'pg'

const [bundlePath] = process.argv.slice(2)
const api = process.env.MEMBER_AUTH_TEST_API || 'http://127.0.0.1:5173'

function loadDemoCredentials() {
  if (!bundlePath) throw new Error('Pass the encrypted credential bundle path as the only argument.')
  const key = Buffer.from(process.env.MEMBER_CREDENTIAL_BUNDLE_KEY || '', 'base64url')
  if (key.length !== 32) throw new Error('Credential bundle key is not configured.')
  const envelope = JSON.parse(readFileSync(bundlePath, 'utf8'))
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64url'))
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64url')),
    decipher.final(),
  ])
  return JSON.parse(plaintext.toString('utf8')).credentials
}

function report(name, passed) {
  process.stdout.write(`${passed ? 'PASS' : 'FAIL'} ${name}\n`)
  if (!passed) process.exitCode = 1
}

async function login(credential) {
  const response = await fetch(`${api}/api/member/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ memberNumber: credential.memberNumber, password: credential.password }),
  })
  return { response, cookie: response.headers.get('set-cookie')?.split(';')[0] }
}

async function main() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 12000 })
  await client.connect()
  try {
    const result = await client.query(
      `SELECT count(*) AS credential_count,
              count(*) FILTER (WHERE password_hash NOT LIKE 'scrypt$%') AS non_scrypt_count,
              count(*) FILTER (WHERE m.member_id IS NULL) AS orphan_count
       FROM public.member_auth_credentials AS c
       LEFT JOIN public.members AS m ON m.member_id = c.member_id`,
    )
    const row = result.rows[0]
    report('Neon stores 1,000 scrypt hashes with valid member links and no plaintext rows', Number(row.credential_count) === 1000 && Number(row.non_scrypt_count) === 0 && Number(row.orphan_count) === 0)
  } finally {
    await client.end()
  }

  const credentials = loadDemoCredentials()
  if (!Array.isArray(credentials) || credentials.length < 2) throw new Error('Credential bundle is incomplete.')
  const [first, second] = credentials

  const firstLogin = await login(first)
  const firstLoginPayload = await firstLogin.response.json()
  report('seeded member login succeeds', firstLogin.response.ok)
  report('member session cookie is HttpOnly and SameSite', /HttpOnly/i.test(firstLogin.response.headers.get('set-cookie') || '') && /SameSite=Strict/i.test(firstLogin.response.headers.get('set-cookie') || ''))

  let ownHistory = []
  if (firstLogin.cookie) {
    const profileResponse = await fetch(`${api}/api/member/me`, { headers: { cookie: firstLogin.cookie } })
    const profile = await profileResponse.json()
    report('profile is derived from verified session', profileResponse.ok && profile.data?.member?.memberNumber === first.memberNumber)

    const historyResponse = await fetch(`${api}/api/member/borrowing`, { headers: { cookie: firstLogin.cookie } })
    const history = await historyResponse.json()
    ownHistory = history.data || []
    report('authenticated member history returns actual database rows', historyResponse.ok && ownHistory.length > 0)

    const attemptedOtherId = await fetch(`${api}/api/member/borrowing?memberId=2`, { headers: { cookie: firstLogin.cookie } })
    const attemptedOtherPayload = await attemptedOtherId.json()
    report('client-supplied member ID cannot change history identity', attemptedOtherId.ok && JSON.stringify(attemptedOtherPayload.data) === JSON.stringify(ownHistory))

    const librarianOnlyHistory = await fetch(`${api}/api/members/2/borrowing`, { headers: { cookie: firstLogin.cookie } })
    report('member cookie cannot access librarian-only history route', librarianOnlyHistory.status === 401 || librarianOnlyHistory.status === 503)
  } else {
    report('profile is derived from verified session', false)
    report('authenticated member history returns actual database rows', false)
    report('client-supplied member ID cannot change history identity', false)
    report('member cookie cannot access librarian-only history route', false)
  }

  const secondLogin = await login(second)
  const secondLoginPayload = await secondLogin.response.json()
  let secondHistory = []
  if (secondLogin.cookie) {
    const secondHistoryResponse = await fetch(`${api}/api/member/borrowing`, { headers: { cookie: secondLogin.cookie } })
    const payload = await secondHistoryResponse.json()
    secondHistory = payload.data || []
  }
  const firstIds = new Set(ownHistory.map((row) => row.borrow_record_id))
  report('second seeded member has an independent session and history', secondLogin.response.ok && secondHistory.length > 0 && secondHistory.every((row) => !firstIds.has(row.borrow_record_id)))

  const wrongPassword = await fetch(`${api}/api/member/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ memberNumber: first.memberNumber, password: `${first.password}wrong` }),
  })
  report('incorrect password is rejected', wrongPassword.status === 401)

  const unauthenticated = await fetch(`${api}/api/member/borrowing`)
  report('unauthenticated borrowing history is rejected', unauthenticated.status === 401)

  const librarianToken = process.env.LIBRARIAN_API_TOKEN
  const librarianResponse = await fetch(`${api}/api/members?limit=1`, {
    headers: librarianToken ? { authorization: `Bearer ${librarianToken}` } : {},
  })
  report('existing librarian authentication remains available', Boolean(librarianToken) && librarianResponse.ok)

  if (!firstLoginPayload.data?.member || !secondLoginPayload.data?.member) process.exitCode = 1
}

main().catch((error) => {
  process.stderr.write(`Live member auth verification failed (${error?.name || 'Error'}${error?.code ? `/${error.code}` : ''}).\n`)
  process.exitCode = 1
})
