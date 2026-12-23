import { createHash, timingSafeEqual } from 'node:crypto'
import { Router } from 'express'

const bookFields = {
  title: 'title',
  isbn: 'isbn',
  subtitle: 'subtitle',
  publisher: 'publisher',
  publicationYear: 'publication_year',
  languageCode: 'language_code',
  description: 'description',
  totalCopies: 'total_copies',
}

const memberFields = {
  memberNumber: 'member_number',
  firstName: 'first_name',
  lastName: 'last_name',
  email: 'email',
  role: 'role',
  status: 'status',
}

const bookSelect = `
  SELECT
    b.book_id,
    b.isbn,
    b.title,
    b.subtitle,
    b.publisher,
    b.publication_year,
    b.language_code,
    b.description,
    b.total_copies,
    COALESCE(availability.active_borrowings, 0) AS active_borrowings,
    COALESCE(availability.available_copies, 0) AS available_copies,
    COALESCE(availability.over_capacity, false) AS over_capacity,
    COALESCE(author_data.authors, '[]'::jsonb) AS authors,
    COALESCE(category_data.categories, '[]'::jsonb) AS categories,
    b.created_at
  FROM books AS b
  LEFT JOIN book_availability AS availability ON availability.book_id = b.book_id
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(
      jsonb_build_object('authorId', a.author_id, 'name', a.display_name)
      ORDER BY ba.author_order
    ) AS authors
    FROM book_authors AS ba
    JOIN authors AS a ON a.author_id = ba.author_id
    WHERE ba.book_id = b.book_id
  ) AS author_data ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(
      jsonb_build_object('categoryId', c.category_id, 'name', c.name)
      ORDER BY lower(c.name)
    ) AS categories
    FROM book_category_links AS bcl
    JOIN book_categories AS c ON c.category_id = bcl.category_id
    WHERE bcl.book_id = b.book_id
  ) AS category_data ON true
`

class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function fail(status, code, message) {
  throw new ApiError(status, code, message)
}

function requireObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    fail(400, 'invalid_body', 'A JSON object is required.')
  }
  return body
}

function rejectUnknownKeys(body, allowed) {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key))
  if (unknown.length) fail(400, 'unknown_fields', `Unknown field: ${unknown[0]}.`)
}

function parseId(value, field = 'id') {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    fail(400, 'invalid_id', `${field} must be a positive integer.`)
  }
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) fail(400, 'invalid_id', `${field} is too large.`)
  return parsed
}

function parseOptionalId(value, field) {
  if (value === undefined || value === '') return null
  return parseId(String(value), field)
}

function parsePage(query) {
  const limit = query.limit === undefined ? 25 : Number(query.limit)
  const offset = query.offset === undefined ? 0 : Number(query.offset)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    fail(400, 'invalid_pagination', 'limit must be an integer from 1 to 100.')
  }
  if (!Number.isInteger(offset) || offset < 0 || offset > 1000000) {
    fail(400, 'invalid_pagination', 'offset must be a non-negative integer.')
  }
  return { limit, offset }
}

function optionalText(value, field, maxLength, { nullable = true } = {}) {
  if (value === null && nullable) return null
  if (typeof value !== 'string') fail(400, 'invalid_field', `${field} must be text.`)
  const trimmed = value.trim()
  if (!trimmed && !nullable) fail(400, 'invalid_field', `${field} cannot be empty.`)
  if (trimmed.length > maxLength) fail(400, 'invalid_field', `${field} is too long.`)
  return trimmed || (nullable ? null : trimmed)
}

function parseIdArray(value, field) {
  if (!Array.isArray(value) || value.length > 100) {
    fail(400, 'invalid_field', `${field} must be an array with at most 100 IDs.`)
  }
  const ids = value.map((item) => {
    const parsed = Number(item)
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      fail(400, 'invalid_field', `${field} must contain positive integer IDs.`)
    }
    return parsed
  })
  if (new Set(ids).size !== ids.length) fail(400, 'invalid_field', `${field} cannot contain duplicate IDs.`)
  return ids
}

function validateIsbn(value) {
  if (value === null) return null
  if (typeof value !== 'string' || !/^(97[89]\d{10}|\d{9}[\dX])$/i.test(value)) {
    fail(400, 'invalid_isbn', 'isbn must be a 10- or 13-character ISBN without punctuation.')
  }
  return value.toUpperCase()
}

function validateBookInput(body, partial) {
  requireObject(body)
  const allowed = [...Object.keys(bookFields), 'authorIds', 'categoryIds']
  rejectUnknownKeys(body, allowed)
  if (!partial && (typeof body.title !== 'string' || !body.title.trim())) {
    fail(400, 'invalid_field', 'title is required.')
  }
  if (partial && Object.keys(body).length === 0) {
    fail(400, 'empty_update', 'At least one field is required.')
  }

  const fields = {}
  for (const [key, column] of Object.entries(bookFields)) {
    if (!(key in body)) continue
    if (key === 'title') fields[column] = optionalText(body[key], key, 500, { nullable: false })
    else if (key === 'isbn') fields[column] = validateIsbn(body[key])
    else if (key === 'publicationYear') {
      const value = body[key]
      if (value !== null && (!Number.isInteger(value) || value < 1 || value > 9999)) {
        fail(400, 'invalid_field', 'publicationYear must be a year from 1 to 9999 or null.')
      }
      fields[column] = value
    } else if (key === 'totalCopies') {
      if (!Number.isInteger(body[key]) || body[key] < 0) {
        fail(400, 'invalid_field', 'totalCopies must be a non-negative integer.')
      }
      fields[column] = body[key]
    } else {
      fields[column] = optionalText(body[key], key, key === 'description' ? 12000 : 300)
    }
  }

  const authorIds = 'authorIds' in body ? parseIdArray(body.authorIds, 'authorIds') : undefined
  const categoryIds = 'categoryIds' in body ? parseIdArray(body.categoryIds, 'categoryIds') : undefined
  if (!partial && !('total_copies' in fields)) fields.total_copies = 0
  return { fields, authorIds, categoryIds }
}

function validateMemberInput(body, partial) {
  requireObject(body)
  rejectUnknownKeys(body, Object.keys(memberFields))
  if (!partial) {
    for (const field of ['memberNumber', 'firstName', 'lastName']) {
      if (typeof body[field] !== 'string' || !body[field].trim()) {
        fail(400, 'invalid_field', `${field} is required.`)
      }
    }
  }
  if (partial && Object.keys(body).length === 0) {
    fail(400, 'empty_update', 'At least one field is required.')
  }

  const fields = {}
  for (const [key, column] of Object.entries(memberFields)) {
    if (!(key in body)) continue
    if (key === 'memberNumber') fields[column] = optionalText(body[key], key, 80, { nullable: false })
    else if (key === 'firstName' || key === 'lastName') fields[column] = optionalText(body[key], key, 100, { nullable: false })
    else if (key === 'email') fields[column] = optionalText(body[key], key, 320)
    else if (key === 'role' && !['member', 'librarian', 'admin'].includes(body[key])) {
      fail(400, 'invalid_field', 'role must be member, librarian, or admin.')
    } else if (key === 'status' && !['active', 'suspended', 'closed'].includes(body[key])) {
      fail(400, 'invalid_field', 'status must be active, suspended, or closed.')
    } else fields[column] = body[key]
  }
  if (!partial) {
    fields.role ??= 'member'
    fields.status ??= 'active'
  }
  return fields
}

function validateDueDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail(400, 'invalid_due_date', 'dueOn must use YYYY-MM-DD format.')
  }
  const parsed = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    fail(400, 'invalid_due_date', 'dueOn is not a valid calendar date.')
  }
  if (value < new Date().toISOString().slice(0, 10)) {
    fail(400, 'invalid_due_date', 'dueOn cannot be in the past.')
  }
  return value
}

function validateBorrowInput(body) {
  requireObject(body)
  rejectUnknownKeys(body, ['memberId', 'bookId', 'dueOn', 'notes'])
  const memberId = parseId(String(body.memberId), 'memberId')
  const bookId = parseId(String(body.bookId), 'bookId')
  const dueOn = validateDueDate(body.dueOn)
  const notes = body.notes === undefined ? null : optionalText(body.notes, 'notes', 2000)
  return { memberId, bookId, dueOn, notes }
}

function validateReturnInput(body) {
  if (body === undefined) return { bookCondition: 'good', notes: null }
  requireObject(body)
  rejectUnknownKeys(body, ['bookCondition', 'notes'])
  const bookCondition = body.bookCondition ?? 'good'
  if (!['good', 'damaged'].includes(bookCondition)) {
    fail(400, 'invalid_field', 'bookCondition must be good or damaged.')
  }
  const notes = body.notes === undefined ? null : optionalText(body.notes, 'notes', 2000)
  return { bookCondition, notes }
}

function checkLibrarian(request, response, next, configuredToken) {
  if (!configuredToken) {
    return response.status(503).json({ error: { code: 'auth_not_configured', message: 'Librarian access is not configured.' } })
  }
  const suppliedToken = request.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!suppliedToken) {
    return response.status(401).json({ error: { code: 'unauthorized', message: 'A librarian bearer token is required.' } })
  }
  const expectedHash = createHash('sha256').update(configuredToken).digest()
  const suppliedHash = createHash('sha256').update(suppliedToken).digest()
  if (!timingSafeEqual(expectedHash, suppliedHash)) {
    return response.status(401).json({ error: { code: 'unauthorized', message: 'The librarian token is invalid.' } })
  }
  return next()
}

async function inTransaction(pool, work) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

async function replaceLinks(client, table, column, bookId, ids) {
  const allowedTables = { book_authors: 'author_id', book_category_links: 'category_id' }
  if (allowedTables[table] !== column) throw new Error('Invalid link table configuration.')
  await client.query(`DELETE FROM ${table} WHERE book_id = $1`, [bookId])
  for (const id of ids) {
    await client.query(`INSERT INTO ${table} (book_id, ${column}) VALUES ($1, $2)`, [bookId, id])
  }
}

async function findBook(queryable, bookId) {
  const result = await queryable.query(`${bookSelect} WHERE b.book_id = $1`, [bookId])
  return result.rows[0] ?? null
}

export async function searchCatalog(queryable, { queryText = null, categoryId = null, limit = 25, offset = 0 } = {}) {
  return queryable.query(
    `${bookSelect}
     WHERE ($1::text IS NULL
       OR b.search_vector @@ websearch_to_tsquery('english', $1)
       OR EXISTS (
         SELECT 1
         FROM book_authors AS search_link
         JOIN authors AS search_author ON search_author.author_id = search_link.author_id
         WHERE search_link.book_id = b.book_id
           AND to_tsvector('english', search_author.display_name) @@ websearch_to_tsquery('english', $1)
       )
       OR EXISTS (
         SELECT 1
         FROM book_category_links AS search_category_link
         JOIN book_categories AS search_category
           ON search_category.category_id = search_category_link.category_id
         WHERE search_category_link.book_id = b.book_id
           AND to_tsvector('english', search_category.name) @@ websearch_to_tsquery('english', $1)
       ))
       AND ($2::bigint IS NULL OR EXISTS (
         SELECT 1 FROM book_category_links AS filter_link
         WHERE filter_link.book_id = b.book_id AND filter_link.category_id = $2
       ))
     ORDER BY lower(b.title), b.book_id
     LIMIT $3 OFFSET $4`,
    [queryText, categoryId, limit, offset],
  )
}

function createAssignments(fields, firstParameter = 1) {
  const entries = Object.entries(fields)
  return {
    entries,
    assignments: entries.map(([column], index) => `${column} = $${index + firstParameter}`).join(', '),
    values: entries.map(([, value]) => value),
  }
}

export function createLibraryRouter(pool, configuredToken = process.env.LIBRARIAN_API_TOKEN) {
  const router = Router()
  const librarian = (request, response, next) => checkLibrarian(request, response, next, configuredToken)

  router.get('/librarian/dashboard', librarian, async (_request, response) => {
    const result = await pool.query(
      `SELECT
         (SELECT count(*) FROM books)::bigint AS total_books,
         (SELECT coalesce(sum(total_copies), 0) FROM books)::bigint AS registered_copies,
         (SELECT count(*) FROM members)::bigint AS total_members,
         (SELECT count(*) FROM borrow_record_status WHERE return_status IN ('borrowed', 'overdue'))::bigint AS current_loans,
         (SELECT count(*) FROM borrow_record_status WHERE return_status = 'borrowed' AND due_on <= CURRENT_DATE + 7)::bigint AS due_this_week,
         (SELECT count(*) FROM borrow_record_status WHERE is_overdue)::bigint AS overdue_count,
         (SELECT count(*) FROM borrow_records WHERE borrowed_at >= date_trunc('month', CURRENT_DATE::timestamp))::bigint AS monthly_borrows,
         (
           SELECT coalesce(jsonb_agg(jsonb_build_object('label', weekly.label, 'count', weekly.borrow_count) ORDER BY weekly.week_start), '[]'::jsonb)
           FROM (
             SELECT weeks.week_start,
                    to_char(weeks.week_start, 'Mon DD') AS label,
                    count(br.borrow_record_id)::bigint AS borrow_count
             FROM generate_series(
               date_trunc('week', CURRENT_DATE::timestamp) - interval '3 weeks',
               date_trunc('week', CURRENT_DATE::timestamp),
               interval '1 week'
             ) AS weeks(week_start)
             LEFT JOIN borrow_records AS br
               ON br.borrowed_at >= weeks.week_start
              AND br.borrowed_at < weeks.week_start + interval '1 week'
             GROUP BY weeks.week_start
           ) AS weekly
         ) AS weekly_borrows,
         (
           SELECT coalesce(jsonb_agg(jsonb_build_object(
             'book_id', popular.book_id,
             'title', popular.title,
             'total_borrows', popular.total_borrows,
             'borrows_last_30_days', popular.borrows_last_30_days,
             'authors', popular.authors
           ) ORDER BY popular.total_borrows DESC, lower(popular.title), popular.book_id), '[]'::jsonb)
           FROM (
             SELECT stats.book_id, stats.title, stats.total_borrows, stats.borrows_last_30_days,
                    coalesce(author_data.authors, '[]'::jsonb) AS authors
             FROM book_borrowing_statistics AS stats
             LEFT JOIN LATERAL (
               SELECT jsonb_agg(a.display_name ORDER BY ba.author_order) AS authors
               FROM book_authors AS ba
               JOIN authors AS a ON a.author_id = ba.author_id
               WHERE ba.book_id = stats.book_id
             ) AS author_data ON true
             WHERE stats.total_borrows > 0
             ORDER BY stats.total_borrows DESC, lower(stats.title), stats.book_id
             LIMIT 5
           ) AS popular
         ) AS popular_books,
         (
           SELECT coalesce(jsonb_agg(jsonb_build_object(
             'borrow_record_id', overdue.borrow_record_id,
             'member_id', overdue.member_id,
             'member_number', overdue.member_number,
             'first_name', overdue.first_name,
             'last_name', overdue.last_name,
             'title', overdue.title,
             'borrowed_at', overdue.borrowed_at,
             'due_on', overdue.due_on,
             'return_status', overdue.return_status
           ) ORDER BY overdue.due_on, overdue.borrow_record_id), '[]'::jsonb)
           FROM (
             SELECT s.borrow_record_id, s.member_id, m.member_number, m.first_name, m.last_name,
                    b.title, s.borrowed_at, s.due_on, s.return_status
             FROM borrow_record_status AS s
             JOIN members AS m ON m.member_id = s.member_id
             JOIN books AS b ON b.book_id = s.book_id
             WHERE s.is_overdue
             ORDER BY s.due_on, s.borrow_record_id
             LIMIT 8
           ) AS overdue
         ) AS overdue_records`,
    )
    response.json({ data: result.rows[0] })
  })

  router.get('/books', async (request, response) => {
    const { limit, offset } = parsePage(request.query)
    const queryText = typeof request.query.q === 'string' ? request.query.q.trim() : ''
    if (queryText.length > 200) fail(400, 'invalid_query', 'q cannot exceed 200 characters.')
    const categoryId = parseOptionalId(request.query.categoryId, 'categoryId')
    const result = await searchCatalog(pool, {
      queryText: queryText || null,
      categoryId,
      limit,
      offset,
    })
    response.json({ data: result.rows, pagination: { limit, offset } })
  })

  router.get('/books/:bookId/availability', async (request, response) => {
    const bookId = parseId(request.params.bookId, 'bookId')
    const result = await pool.query(
      `SELECT book_id, title, total_copies, active_borrowings, available_copies, over_capacity
       FROM book_availability WHERE book_id = $1`,
      [bookId],
    )
    if (!result.rows[0]) fail(404, 'book_not_found', 'Book not found.')
    response.json({ data: result.rows[0] })
  })

  router.get('/books/:bookId', async (request, response) => {
    const bookId = parseId(request.params.bookId, 'bookId')
    const book = await findBook(pool, bookId)
    if (!book) fail(404, 'book_not_found', 'Book not found.')
    response.json({ data: book })
  })

  router.post('/books', librarian, async (request, response) => {
    const { fields, authorIds, categoryIds } = validateBookInput(request.body, false)
    const book = await inTransaction(pool, async (client) => {
      const columns = Object.keys(fields)
      const values = Object.values(fields)
      const placeholders = values.map((_, index) => `$${index + 1}`)
      const inserted = await client.query(
        `INSERT INTO books (${columns.join(', ')})
         VALUES (${placeholders.join(', ')})
         RETURNING book_id`,
        values,
      )
      const bookId = inserted.rows[0].book_id
      if (authorIds !== undefined) await replaceLinks(client, 'book_authors', 'author_id', bookId, authorIds)
      if (categoryIds !== undefined) await replaceLinks(client, 'book_category_links', 'category_id', bookId, categoryIds)
      return findBook(client, bookId)
    })
    response.status(201).json({ data: book })
  })

  router.patch('/books/:bookId', librarian, async (request, response) => {
    const bookId = parseId(request.params.bookId, 'bookId')
    const { fields, authorIds, categoryIds } = validateBookInput(request.body, true)
    const book = await inTransaction(pool, async (client) => {
      const locked = await client.query(
        'SELECT book_id FROM books WHERE book_id = $1 FOR UPDATE',
        [bookId],
      )
      if (!locked.rows[0]) fail(404, 'book_not_found', 'Book not found.')

      if ('total_copies' in fields) {
        const availability = await client.query(
          'SELECT active_borrowings FROM book_availability WHERE book_id = $1',
          [bookId],
        )
        if (fields.total_copies < Number(availability.rows[0].active_borrowings)) {
          fail(409, 'copies_below_active_loans', 'totalCopies cannot be lower than the active borrowing count.')
        }
      }

      if (Object.keys(fields).length > 0) {
        const update = createAssignments(fields, 2)
        await client.query(
          `UPDATE books SET ${update.assignments} WHERE book_id = $1`,
          [bookId, ...update.values],
        )
      }
      if (authorIds !== undefined) await replaceLinks(client, 'book_authors', 'author_id', bookId, authorIds)
      if (categoryIds !== undefined) await replaceLinks(client, 'book_category_links', 'category_id', bookId, categoryIds)
      return findBook(client, bookId)
    })
    response.json({ data: book })
  })

  router.get('/authors', async (_request, response) => {
    const result = await pool.query(
      'SELECT author_id, display_name, biography FROM authors ORDER BY lower(display_name), author_id',
    )
    response.json({ data: result.rows })
  })

  router.get('/categories', async (_request, response) => {
    const result = await pool.query(
      'SELECT category_id, name, description FROM book_categories ORDER BY lower(name), category_id',
    )
    response.json({ data: result.rows })
  })

  router.get('/members', librarian, async (request, response) => {
    const { limit, offset } = parsePage(request.query)
    const search = typeof request.query.q === 'string' ? request.query.q.trim() : ''
    if (search.length > 200) fail(400, 'invalid_query', 'q cannot exceed 200 characters.')
    const result = await pool.query(
      `SELECT member_id, member_number, first_name, last_name, email, role, status, joined_at
       FROM members
       WHERE ($1::text IS NULL OR
         lower(member_number) LIKE '%' || lower($1) || '%' OR
         lower(first_name || ' ' || last_name) LIKE '%' || lower($1) || '%' OR
         lower(coalesce(email, '')) LIKE '%' || lower($1) || '%')
       ORDER BY lower(last_name), lower(first_name), member_id
       LIMIT $2 OFFSET $3`,
      [search || null, limit, offset],
    )
    response.json({ data: result.rows, pagination: { limit, offset } })
  })

  router.get('/members/:memberId/borrowing', librarian, async (request, response) => {
    const memberId = parseId(request.params.memberId, 'memberId')
    const { limit, offset } = parsePage(request.query)
    const status = request.query.status ?? null
    if (status !== null && !['borrowed', 'overdue', 'returned'].includes(status)) {
      fail(400, 'invalid_status', 'status must be borrowed, overdue, or returned.')
    }
    const member = await pool.query('SELECT member_id FROM members WHERE member_id = $1', [memberId])
    if (!member.rows[0]) fail(404, 'member_not_found', 'Member not found.')
    const result = await pool.query(
      `SELECT s.borrow_record_id, s.member_id, s.book_id, b.title, s.borrowed_at,
              s.due_on, s.returned_at, s.return_status, s.is_overdue
       FROM borrow_record_status AS s
       JOIN books AS b ON b.book_id = s.book_id
       WHERE s.member_id = $1 AND ($2::text IS NULL OR s.return_status = $2)
       ORDER BY s.borrowed_at DESC, s.borrow_record_id DESC
       LIMIT $3 OFFSET $4`,
      [memberId, status, limit, offset],
    )
    response.json({ data: result.rows, pagination: { limit, offset } })
  })

  router.post('/members', librarian, async (request, response) => {
    const fields = validateMemberInput(request.body, false)
    const insert = createAssignments(fields, 1)
    const result = await pool.query(
      `INSERT INTO members (${insert.entries.map(([column]) => column).join(', ')})
       VALUES (${insert.values.map((_, index) => `$${index + 1}`).join(', ')})
       RETURNING member_id, member_number, first_name, last_name, email, role, status, joined_at`,
      insert.values,
    )
    response.status(201).json({ data: result.rows[0] })
  })

  router.get('/members/:memberId', librarian, async (request, response) => {
    const memberId = parseId(request.params.memberId, 'memberId')
    const result = await pool.query(
      `SELECT member_id, member_number, first_name, last_name, email, role, status, joined_at
       FROM members WHERE member_id = $1`,
      [memberId],
    )
    if (!result.rows[0]) fail(404, 'member_not_found', 'Member not found.')
    response.json({ data: result.rows[0] })
  })

  router.patch('/members/:memberId', librarian, async (request, response) => {
    const memberId = parseId(request.params.memberId, 'memberId')
    const fields = validateMemberInput(request.body, true)
    const update = createAssignments(fields, 2)
    const result = await pool.query(
      `UPDATE members SET ${update.assignments}
       WHERE member_id = $1
       RETURNING member_id, member_number, first_name, last_name, email, role, status, joined_at`,
      [memberId, ...update.values],
    )
    if (!result.rows[0]) fail(404, 'member_not_found', 'Member not found.')
    response.json({ data: result.rows[0] })
  })

  router.get('/borrowing', librarian, async (request, response) => {
    const { limit, offset } = parsePage(request.query)
    const memberId = parseOptionalId(request.query.memberId, 'memberId')
    const bookId = parseOptionalId(request.query.bookId, 'bookId')
    const status = request.query.status ?? null
    if (status !== null && !['borrowed', 'overdue', 'returned'].includes(status)) {
      fail(400, 'invalid_status', 'status must be borrowed, overdue, or returned.')
    }
    const result = await pool.query(
      `SELECT s.borrow_record_id, s.member_id, m.member_number, m.first_name, m.last_name,
              s.book_id, b.title, s.borrowed_at, s.due_on, s.returned_at,
              s.return_status, s.is_overdue
       FROM borrow_record_status AS s
       JOIN members AS m ON m.member_id = s.member_id
       JOIN books AS b ON b.book_id = s.book_id
       WHERE ($1::bigint IS NULL OR s.member_id = $1)
         AND ($2::bigint IS NULL OR s.book_id = $2)
         AND ($3::text IS NULL OR s.return_status = $3)
       ORDER BY CASE WHEN $3::text = 'overdue' THEN s.due_on END ASC NULLS LAST,
                s.borrowed_at DESC, s.borrow_record_id DESC
       LIMIT $4 OFFSET $5`,
      [memberId, bookId, status, limit, offset],
    )
    response.json({ data: result.rows, pagination: { limit, offset } })
  })

  router.post('/borrowing', librarian, async (request, response) => {
    const input = validateBorrowInput(request.body)
    const borrow = await inTransaction(pool, async (client) => {
      const book = await client.query(
        'SELECT book_id FROM books WHERE book_id = $1 FOR UPDATE',
        [input.bookId],
      )
      if (!book.rows[0]) fail(404, 'book_not_found', 'Book not found.')

      const member = await client.query(
        'SELECT member_id, status FROM members WHERE member_id = $1 FOR SHARE',
        [input.memberId],
      )
      if (!member.rows[0]) fail(404, 'member_not_found', 'Member not found.')
      if (member.rows[0].status !== 'active') {
        fail(409, 'member_inactive', 'Only active members can borrow books.')
      }

      const availability = await client.query(
        'SELECT available_copies FROM book_availability WHERE book_id = $1',
        [input.bookId],
      )
      if (Number(availability.rows[0]?.available_copies ?? 0) < 1) {
        fail(409, 'book_unavailable', 'No copies of this book are currently available.')
      }

      const inserted = await client.query(
        `INSERT INTO borrow_records (member_id, book_id, due_on, notes)
         VALUES ($1, $2, $3, $4)
         RETURNING borrow_record_id, member_id, book_id, borrowed_at, due_on`,
        [input.memberId, input.bookId, input.dueOn, input.notes],
      )
      return inserted.rows[0]
    })
    response.status(201).json({ data: { ...borrow, return_status: 'borrowed', is_overdue: false } })
  })

  router.post('/borrowing/:borrowRecordId/return', librarian, async (request, response) => {
    const borrowRecordId = parseId(request.params.borrowRecordId, 'borrowRecordId')
    const input = validateReturnInput(request.body)
    const returned = await inTransaction(pool, async (client) => {
      const borrow = await client.query(
        'SELECT borrow_record_id FROM borrow_records WHERE borrow_record_id = $1 FOR UPDATE',
        [borrowRecordId],
      )
      if (!borrow.rows[0]) fail(404, 'borrow_record_not_found', 'Borrow record not found.')

      const priorReturn = await client.query(
        'SELECT return_record_id FROM return_records WHERE borrow_record_id = $1',
        [borrowRecordId],
      )
      if (priorReturn.rows[0]) fail(409, 'already_returned', 'This borrowing already has a return record.')

      const inserted = await client.query(
        `INSERT INTO return_records (borrow_record_id, book_condition, notes)
         VALUES ($1, $2, $3)
         RETURNING return_record_id, borrow_record_id, returned_at, received_by, book_condition, notes`,
        [borrowRecordId, input.bookCondition, input.notes],
      )
      return inserted.rows[0]
    })
    response.status(201).json({ data: returned })
  })

  router.use((error, _request, response, _next) => {
    if (error instanceof ApiError) {
      return response.status(error.status).json({ error: { code: error.code, message: error.message } })
    }
    if (error?.code === '23505') {
      return response.status(409).json({ error: { code: 'conflict', message: 'A record with those unique values already exists.' } })
    }
    if (error?.code === '23503') {
      return response.status(409).json({ error: { code: 'invalid_reference', message: 'One or more referenced records do not exist.' } })
    }
    if (error?.code === '23514' || error?.code === '22P02') {
      return response.status(400).json({ error: { code: 'invalid_value', message: 'One or more values are invalid.' } })
    }
    console.error('Library API request failed.', error?.code ?? 'unknown_error')
    return response.status(500).json({ error: { code: 'internal_error', message: 'The request could not be completed.' } })
  })

  return router
}
