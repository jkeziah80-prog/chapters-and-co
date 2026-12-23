const expectedTables = [
  'members',
  'member_auth_credentials',
  'authors',
  'book_categories',
  'books',
  'book_authors',
  'book_category_links',
  'borrow_records',
  'return_records',
]

const expectedViews = [
  'borrow_record_status',
  'book_availability',
  'book_borrowing_statistics',
]

const expectedIndexes = [
  'uq_members_email_lower',
  'uq_book_categories_name_lower',
  'ix_books_title_lower',
  'ix_books_search_vector',
  'ix_book_authors_author_id',
  'ix_book_category_links_category_id',
  'ix_borrow_records_member_history',
  'ix_borrow_records_book_history',
  'ix_borrow_records_due_on',
  'ix_return_records_returned_at',
]

function missingFrom(expected, actual) {
  const found = new Set(actual)
  return expected.filter((name) => !found.has(name))
}

export async function verifyDatabase(pool) {
  const client = await pool.connect()
  let transactionOpen = false

  try {
    await client.query('BEGIN READ ONLY')
    transactionOpen = true

    const targetResult = await client.query(
      'SELECT current_database() AS database_name, current_schema() AS schema_name',
    )
    const target = targetResult.rows[0]

    const tablesResult = await client.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = $1 AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
      ['public'],
    )
    const viewsResult = await client.query(
      `SELECT table_name
       FROM information_schema.views
       WHERE table_schema = $1
       ORDER BY table_name`,
      ['public'],
    )
    const indexesResult = await client.query(
      `SELECT indexname
       FROM pg_indexes
       WHERE schemaname = $1 AND indexname = ANY($2::text[])
       ORDER BY indexname`,
      ['public', expectedIndexes],
    )

    const actualTables = tablesResult.rows.map((row) => row.table_name)
    const actualViews = viewsResult.rows.map((row) => row.table_name)
    const actualIndexes = indexesResult.rows.map((row) => row.indexname)
    const missing = {
      tables: missingFrom(expectedTables, actualTables),
      views: missingFrom(expectedViews, actualViews),
      indexes: missingFrom(expectedIndexes, actualIndexes),
    }

    const result = {
      database: target.database_name,
      schema: target.schema_name,
      counts: {
        tables: expectedTables.length - missing.tables.length,
        views: expectedViews.length - missing.views.length,
        indexes: expectedIndexes.length - missing.indexes.length,
      },
      missing,
      ok:
        target.database_name === 'neondb' &&
        target.schema_name === 'public' &&
        Object.values(missing).every((items) => items.length === 0),
    }

    await client.query('ROLLBACK')
    transactionOpen = false
    return result
  } catch (error) {
    if (transactionOpen) {
      await client.query('ROLLBACK').catch(() => {})
    }
    throw error
  } finally {
    client.release()
  }
}
