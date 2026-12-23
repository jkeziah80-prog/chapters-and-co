import { pool } from './db.js'
import { verifyDatabase } from './schema-check.js'

try {
  const result = await verifyDatabase(pool)

  if (!result.ok) {
    console.error('Read-only database verification failed.')
    console.error(`Target: ${result.database}.${result.schema}`)
    console.error(`Verified objects: ${result.counts.tables} tables, ${result.counts.views} views, ${result.counts.indexes} named indexes.`)
    for (const [kind, names] of Object.entries(result.missing)) {
      if (names.length > 0) console.error(`Missing ${kind}: ${names.join(', ')}`)
    }
    process.exitCode = 1
  } else {
    console.log(`Read-only verification passed for ${result.database}.${result.schema}.`)
    console.log(`Verified ${result.counts.tables} tables, ${result.counts.views} views, and ${result.counts.indexes} named indexes.`)
  }
} catch (error) {
  console.error('Read-only database verification failed; check DATABASE_URL and network access.')
  if (error.code) console.error(`PostgreSQL error code: ${error.code}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
