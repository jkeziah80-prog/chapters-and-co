import 'dotenv/config'
import { GoogleGenAI } from '@google/genai'
import { createApp } from './app.js'
import { pool } from './db.js'

const port = Number.parseInt(process.env.API_PORT || '3001', 10)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('API_PORT must be a valid TCP port.')
}

const geminiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null

const app = createApp({ pool, geminiClient })
const server = app.listen(port, '127.0.0.1', () => {
  console.log(`Local API listening on http://127.0.0.1:${port}`)
})

async function shutdown() {
  server.close(async () => {
    await pool.end()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
