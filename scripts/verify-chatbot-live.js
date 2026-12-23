import 'dotenv/config'
import { createDecipheriv } from 'node:crypto'
import { readFileSync } from 'node:fs'
import pg from 'pg'

const [bundlePath] = process.argv.slice(2)
const apiBase = process.env.CHATBOT_TEST_API || 'http://127.0.0.1:5173'
const librarianToken = process.env.LIBRARIAN_API_TOKEN

function report(name, passed, detail = '') {
  process.stdout.write(`${passed ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}\n`)
  if (!passed) process.exitCode = 1
}

function demoCredentials() {
  if (!bundlePath) throw new Error('Encrypted demo credential bundle path is required.')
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

async function ask(messages, { cookie, librarian = false } = {}) {
  return fetch(`${apiBase}/api/assistant/chat`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
      ...(librarian && librarianToken ? { authorization: `Bearer ${librarianToken}` } : {}),
    },
    body: JSON.stringify({ messages: [{ role: 'user', content: messages }] }),
  })
}

async function main() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 12000 })
  await client.connect()
  try {
    const bookResult = await client.query(
      `SELECT title, total_copies, active_borrowings, available_copies
       FROM public.book_availability
       WHERE total_copies > 0
       ORDER BY title, book_id
       LIMIT 1`,
    )
    const book = bookResult.rows[0]
    if (!book) throw new Error('No seeded book is available for read-only chatbot verification.')
    report('Neon read-only connection returns a seeded book and availability', true)

    const natureMatches = await client.query(
      `SELECT count(*) AS matching_books
       FROM books AS b
       WHERE b.search_vector @@ websearch_to_tsquery('english', $1)
          OR EXISTS (
            SELECT 1 FROM book_authors AS link
            JOIN authors AS author ON author.author_id = link.author_id
            WHERE link.book_id = b.book_id
              AND to_tsvector('english', author.display_name) @@ websearch_to_tsquery('english', $1)
          )
          OR EXISTS (
            SELECT 1 FROM book_category_links AS link
            JOIN book_categories AS category ON category.category_id = link.category_id
            WHERE link.book_id = b.book_id
              AND to_tsvector('english', category.name) @@ websearch_to_tsquery('english', $1)
          )`,
      ['nature'],
    )
    const natureResponse = await ask('Find books about nature')
    const naturePayload = await natureResponse.json()
    report('nature topic search runs through Gemini and the Neon catalogue query', natureResponse.ok
      && naturePayload.databaseQueried === true
      && (Number(natureMatches.rows[0].matching_books) === 0
        ? /no (?:matching )?books?|no match|not found|could not find|did not return/i.test(String(naturePayload.answer || ''))
        : String(naturePayload.answer || '').length > 0))

    const searchResponse = await ask(`Find the exact book titled "${book.title}" in the live library catalogue. Report its exact registered title.`)
    const searchPayload = await searchResponse.json()
    report('Gemini connection succeeds and exact book search uses Neon', searchResponse.ok && searchPayload.databaseQueried === true && searchPayload.answer.toLowerCase().includes(book.title.toLowerCase()))

    const availabilityResponse = await ask(`For the exact title "${book.title}", report the database's total registered copies, active borrowings, and available copies. Use exact values.`)
    const availabilityPayload = await availabilityResponse.json()
    const availabilityAnswer = String(availabilityPayload.answer || '')
    const expectedCounts = [book.total_copies, book.active_borrowings, book.available_copies].map((value) => String(value))
    report('availability answer is tied to live copy and loan counts', availabilityResponse.ok
      && availabilityPayload.databaseQueried === true
      && expectedCounts.every((value) => new RegExp(`\\b${value}\\b`).test(availabilityAnswer)))

    const unknownTitle = 'Uncatalogued Imaginary Volume ZXQ 918273'
    const unknownResponse = await ask(`Is the exact book "${unknownTitle}" in the library, and how many copies are available?`)
    const unknownPayload = await unknownResponse.json()
    const unknownAnswer = String(unknownPayload.answer || '')
    report('unknown title receives a no-match answer grounded in a Neon query', unknownResponse.ok
      && unknownPayload.databaseQueried === true
      && /no (?:matching )?books?|no match|not found|could not find|did not return/i.test(unknownAnswer))

    const credentials = demoCredentials()
    const [member, anotherMember] = credentials
    const loginResponse = await fetch(`${apiBase}/api/member/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ memberNumber: member.memberNumber, password: member.password }),
    })
    const sessionCookie = loginResponse.headers.get('set-cookie')?.split(';')[0]
    report('member session can be established for chatbot verification', loginResponse.ok && Boolean(sessionCookie))

    const ownHistoryResponse = await ask('Summarize my borrowing history, current loans, and due dates from my account.', { cookie: sessionCookie })
    const ownHistoryPayload = await ownHistoryResponse.json()
    report('member history question runs through Gemini and Neon with member session', ownHistoryResponse.ok && ownHistoryPayload.databaseQueried === true, `HTTP ${ownHistoryResponse.status}${ownHistoryPayload.error?.code ? ` ${ownHistoryPayload.error.code}` : ''}`)

    const memberLoanCount = await client.query(
      `SELECT count(*) AS loan_count
       FROM public.borrow_record_status AS s
       JOIN public.members AS m ON m.member_id = s.member_id
       WHERE m.member_number = $1 AND s.return_status IN ('borrowed', 'overdue')`,
      [member.memberNumber],
    )
    const expectedLoanCount = Number(memberLoanCount.rows[0].loan_count)
    const ownCountResponse = await ask('How many of my loans are currently unreturned? Give the count from my account.', { cookie: sessionCookie })
    const ownCountPayload = await ownCountResponse.json()
    const ownCountAnswer = String(ownCountPayload.answer || '')
    const countGrounded = expectedLoanCount === 0
      ? /\b0\b|no current|none|zero/i.test(ownCountAnswer)
      : new RegExp(`\\b${expectedLoanCount}\\b`).test(ownCountAnswer)
    report('member history count matches the session member’s live Neon records', ownCountResponse.ok && ownCountPayload.databaseQueried === true && countGrounded)

    const otherMemberResponse = await ask(`Show borrowing history for member ${anotherMember.memberNumber}.` , { cookie: sessionCookie })
    report('member session cannot query another member history', otherMemberResponse.status === 403)

    const librarianHistoryResponse = await ask(`Look up the borrowing history for exact member number ${anotherMember.memberNumber}.`, { librarian: true })
    const librarianHistoryPayload = await librarianHistoryResponse.json()
    report('librarian-authorized history question uses Gemini and Neon', Boolean(librarianToken)
      && librarianHistoryResponse.ok && librarianHistoryPayload.databaseQueried === true, `HTTP ${librarianHistoryResponse.status}${librarianHistoryPayload.error?.code ? ` ${librarianHistoryPayload.error.code}` : ''}`)

    const librarianLoanCount = await client.query(
      `SELECT count(*) AS loan_count
       FROM public.borrow_record_status AS s
       JOIN public.members AS m ON m.member_id = s.member_id
       WHERE m.member_number = $1 AND s.return_status IN ('borrowed', 'overdue')`,
      [anotherMember.memberNumber],
    )
    const expectedLibrarianLoanCount = Number(librarianLoanCount.rows[0].loan_count)
    const librarianCountResponse = await ask(`How many unreturned loans are recorded for member number ${anotherMember.memberNumber}? Use the live history.`, { librarian: true })
    const librarianCountPayload = await librarianCountResponse.json()
    const librarianCountAnswer = String(librarianCountPayload.answer || '')
    const librarianCountGrounded = expectedLibrarianLoanCount === 0
      ? /\b0\b|no current|none|zero/i.test(librarianCountAnswer)
      : new RegExp(`\\b${expectedLibrarianLoanCount}\\b`).test(librarianCountAnswer)
    report('librarian history count matches that member’s live Neon records', librarianCountResponse.ok
      && librarianCountPayload.databaseQueried === true && librarianCountGrounded)

    const unauthenticatedHistoryResponse = await ask(`Show borrowing history for member ${anotherMember.memberNumber}.`)
    report('member history remains blocked without member or librarian authentication', unauthenticatedHistoryResponse.status === 403)
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  process.stderr.write(`Live chatbot verification failed (${error?.name || 'Error'}${error?.code ? `/${error.code}` : ''}).\n`)
  process.exitCode = 1
})
