import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createApp } from './app.js'

async function withServer(pool, run, librarianToken = 'test-librarian-token') {
  const server = createServer(createApp({ pool, librarianToken }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  try {
    await run(`http://127.0.0.1:${address.port}`)
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
}

test('catalogue search sends user input as a parameter', async () => {
  let captured
  const pool = { query: async (sql, values) => { captured = { sql, values }; return { rows: [] } } }
  await withServer(pool, async (base) => {
    const response = await fetch(`${base}/api/books?q=${encodeURIComponent("Dune' OR true --")}`)
    assert.equal(response.status, 200)
    assert.deepEqual((await response.json()).data, [])
  })
  assert.match(captured.sql, /websearch_to_tsquery/)
  assert.equal(captured.values[0], "Dune' OR true --")
  assert.doesNotMatch(captured.sql, /Dune' OR true/)
})

test('librarian routes reject unauthenticated access before querying', async () => {
  let queried = false
  const pool = { query: async () => { queried = true; return { rows: [] } } }
  await withServer(pool, async (base) => {
    const response = await fetch(`${base}/api/members`)
    assert.equal(response.status, 401)
    assert.equal((await response.json()).error.code, 'unauthorized')
  })
  assert.equal(queried, false)
})

test('librarian dashboard is protected and returns database-backed summary fields', async () => {
  let capturedSql = ''
  const pool = {
    query: async (sql) => {
      capturedSql = sql
      return { rows: [{ total_books: '5', registered_copies: '14', total_members: '3', current_loans: '2', overdue_count: '1', popular_books: [], overdue_records: [], weekly_borrows: [] }] }
    },
  }
  await withServer(pool, async (base) => {
    const unauthorized = await fetch(`${base}/api/librarian/dashboard`)
    assert.equal(unauthorized.status, 401)
    const response = await fetch(`${base}/api/librarian/dashboard`, { headers: { authorization: 'Bearer test-librarian-token' } })
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.equal(payload.data.total_books, '5')
    assert.equal(payload.data.registered_copies, '14')
    assert.equal(payload.data.current_loans, '2')
  })
  assert.match(capturedSql, /book_borrowing_statistics/)
  assert.match(capturedSql, /borrow_record_status/)
  assert.match(capturedSql, /sum\(total_copies\)/)
})

test('checkout uses a transaction and inserts only after locking and checking availability', async () => {
  const statements = []
  const client = {
    query: async (sql, values = []) => {
      statements.push({ sql, values })
      if (sql.startsWith('SELECT book_id FROM books')) return { rows: [{ book_id: 7 }] }
      if (sql.startsWith('SELECT member_id, status FROM members')) return { rows: [{ member_id: 3, status: 'active' }] }
      if (sql.startsWith('SELECT available_copies FROM book_availability')) return { rows: [{ available_copies: 2 }] }
      if (sql.startsWith('INSERT INTO borrow_records')) {
        return { rows: [{ borrow_record_id: 9, member_id: 3, book_id: 7, borrowed_at: '2026-12-21T00:00:00Z', due_on: '2027-01-05' }] }
      }
      return { rows: [] }
    },
    release() {},
  }
  const pool = { connect: async () => client }
  await withServer(pool, async (base) => {
    const response = await fetch(`${base}/api/borrowing`, {
      method: 'POST',
      headers: { authorization: 'Bearer test-librarian-token', 'content-type': 'application/json' },
      body: JSON.stringify({ memberId: 3, bookId: 7, dueOn: '2027-01-05', notes: 'checked out' }),
    })
    assert.equal(response.status, 201)
    assert.equal((await response.json()).data.borrow_record_id, 9)
  })

  assert.equal(statements[0].sql, 'BEGIN')
  assert.match(statements[1].sql, /FOR UPDATE/)
  assert.match(statements[3].sql, /book_availability/)
  const insert = statements.find(({ sql }) => sql.startsWith('INSERT INTO borrow_records'))
  assert.deepEqual(insert.values, [3, 7, '2027-01-05', 'checked out'])
  assert.equal(statements.at(-1).sql, 'COMMIT')
})

test('invalid JSON receives a client error', async () => {
  const pool = { query: async () => ({ rows: [] }) }
  await withServer(pool, async (base) => {
    const response = await fetch(`${base}/api/borrowing`, {
      method: 'POST',
      headers: { authorization: 'Bearer test-librarian-token', 'content-type': 'application/json' },
      body: '{',
    })
    assert.equal(response.status, 400)
    assert.equal((await response.json()).error.code, 'invalid_json')
  })
})
