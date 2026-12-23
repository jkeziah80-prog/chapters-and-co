import 'dotenv/config'
import pg from 'pg'

const { Pool } = pg
const connectionString = process.env.DATABASE_URL

if (!connectionString) {
  throw new Error('DATABASE_URL is required to start the database service.')
}

export const pool = new Pool({
  connectionString,
  max: 5,
  connectionTimeoutMillis: 8000,
  idleTimeoutMillis: 30000,
})

pool.on('error', () => {
  console.error('An idle PostgreSQL connection encountered an error.')
})
