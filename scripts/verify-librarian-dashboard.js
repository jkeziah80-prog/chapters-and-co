import 'dotenv/config'
import pg from 'pg'

const apiBase = process.env.LIBRARIAN_DASHBOARD_TEST_API || 'http://127.0.0.1:5173'
const token = process.env.LIBRARIAN_API_TOKEN
if (!token) throw new Error('Librarian token is not configured.')

function check(label, passed) {
  process.stdout.write(`${passed ? 'PASS' : 'FAIL'} ${label}\n`)
  if (!passed) process.exitCode = 1
}

async function main() {
  const response = await fetch(`${apiBase}/api/librarian/dashboard`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const payload = await response.json()
  if (!response.ok || !payload.data) throw new Error('Authenticated dashboard API did not return data.')
  const data = payload.data
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 12000 })
  await client.connect()
  try {
    const direct = await client.query(
      `SELECT
         (SELECT count(*) FROM books) AS total_books,
         (SELECT coalesce(sum(total_copies), 0) FROM books) AS registered_copies,
         (SELECT count(*) FROM members) AS total_members,
         (SELECT count(*) FROM borrow_record_status WHERE return_status IN ('borrowed', 'overdue')) AS current_loans,
         (SELECT count(*) FROM borrow_record_status WHERE return_status = 'borrowed' AND due_on <= CURRENT_DATE + 7) AS due_this_week,
         (SELECT count(*) FROM borrow_record_status WHERE is_overdue) AS overdue_count,
         (SELECT count(*) FROM borrow_records WHERE borrowed_at >= date_trunc('month', CURRENT_DATE::timestamp)) AS monthly_borrows`,
    )
    const expected = direct.rows[0]
    process.stdout.write(`Neon totals: titles=${expected.total_books}, copies=${expected.registered_copies}, members=${expected.total_members}, current_loans=${expected.current_loans}, due_this_week=${expected.due_this_week}, overdue=${expected.overdue_count}, this_month=${expected.monthly_borrows}\n`)
    for (const field of ['total_books', 'registered_copies', 'total_members', 'current_loans', 'due_this_week', 'overdue_count', 'monthly_borrows']) {
      check(`dashboard ${field} matches Neon`, Number(data[field]) === Number(expected[field]))
    }

    const popular = await client.query(
      `SELECT book_id, total_borrows
       FROM book_borrowing_statistics
       WHERE total_borrows > 0
       ORDER BY total_borrows DESC, lower(title), book_id
       LIMIT 5`,
    )
    const shownPopular = Array.isArray(data.popular_books) ? data.popular_books : []
    check('popular books match the live borrowing statistics view',
      shownPopular.length === popular.rows.length && shownPopular.every((book, index) =>
        Number(book.book_id) === Number(popular.rows[index]?.book_id)
        && Number(book.total_borrows) === Number(popular.rows[index]?.total_borrows)))

    const overdue = await client.query(
      `SELECT borrow_record_id FROM borrow_record_status
       WHERE is_overdue ORDER BY due_on, borrow_record_id LIMIT 8`,
    )
    const shownOverdue = Array.isArray(data.overdue_records) ? data.overdue_records : []
    check('dashboard overdue rows match the live status view',
      shownOverdue.length === overdue.rows.length && shownOverdue.every((loan, index) =>
        Number(loan.borrow_record_id) === Number(overdue.rows[index]?.borrow_record_id)))

    const firstOverduePage = await fetch(`${apiBase}/api/borrowing?status=overdue&limit=100&offset=0`, {
      headers: { authorization: `Bearer ${token}` },
    })
    const secondOverduePage = await fetch(`${apiBase}/api/borrowing?status=overdue&limit=100&offset=100`, {
      headers: { authorization: `Bearer ${token}` },
    })
    const firstPageRows = (await firstOverduePage.json()).data || []
    const secondPageRows = (await secondOverduePage.json()).data || []
    const firstPageIds = new Set(firstPageRows.map((loan) => loan.borrow_record_id))
    check('overdue activity pages return distinct live records', firstOverduePage.ok && secondOverduePage.ok
      && firstPageRows.length === 100 && secondPageRows.length === 100
      && secondPageRows.every((loan) => !firstPageIds.has(loan.borrow_record_id)))

    const weekly = await client.query(
      `SELECT count(br.borrow_record_id)::bigint AS count
       FROM generate_series(
         date_trunc('week', CURRENT_DATE::timestamp) - interval '3 weeks',
         date_trunc('week', CURRENT_DATE::timestamp), interval '1 week'
       ) AS weeks(week_start)
       LEFT JOIN borrow_records AS br
         ON br.borrowed_at >= weeks.week_start
        AND br.borrowed_at < weeks.week_start + interval '1 week'
       GROUP BY weeks.week_start ORDER BY weeks.week_start`,
    )
    const shownWeekly = Array.isArray(data.weekly_borrows) ? data.weekly_borrows : []
    check('weekly chart values match live borrowing records', shownWeekly.length === weekly.rows.length
      && shownWeekly.every((week, index) => Number(week.count) === Number(weekly.rows[index]?.count)))

    const memberList = await fetch(`${apiBase}/api/members?limit=1&offset=0`, {
      headers: { authorization: `Bearer ${token}` },
    })
    const membersPayload = await memberList.json()
    const sample = membersPayload.data?.[0]
    let lookupWorked = false
    let historyWorked = false
    if (memberList.ok && sample) {
      const lookup = await fetch(`${apiBase}/api/members?limit=5&offset=0&q=${encodeURIComponent(sample.member_number)}`, {
        headers: { authorization: `Bearer ${token}` },
      })
      const lookupPayload = await lookup.json()
      lookupWorked = lookup.ok && lookupPayload.data?.some((member) => Number(member.member_id) === Number(sample.member_id))
      const history = await fetch(`${apiBase}/api/members/${sample.member_id}/borrowing?limit=100&offset=0`, {
        headers: { authorization: `Bearer ${token}` },
      })
      const historyPayload = await history.json()
      const expectedHistory = await client.query('SELECT count(*) FROM borrow_record_status WHERE member_id = $1', [sample.member_id])
      historyWorked = history.ok && Array.isArray(historyPayload.data)
        && historyPayload.data.length === Number(expectedHistory.rows[0].count)
    }
    check('librarian member-number lookup returns a matching Neon member', lookupWorked)
    check('librarian member history count matches Neon', historyWorked)

    const protectedResponse = await fetch(`${apiBase}/api/librarian/dashboard`)
    check('librarian dashboard remains protected by the existing token', protectedResponse.status === 401)
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  process.stderr.write(`Librarian dashboard verification failed (${error?.name || 'Error'}${error?.code ? `/${error.code}` : ''}).\n`)
  process.exitCode = 1
})
