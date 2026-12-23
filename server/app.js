import express from 'express'
import { createLibraryRouter } from './library-api.js'
import { createAssistantRouter } from './library-assistant.js'
import { createMemberAuthRouter } from './member-auth.js'
import { verifyDatabase } from './schema-check.js'

export function createApp({
  pool,
  librarianToken = process.env.LIBRARIAN_API_TOKEN,
  memberSessionSecret = process.env.MEMBER_SESSION_SECRET,
  geminiClient = null,
  geminiModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash',
} = {}) {
  if (!pool) throw new Error('A PostgreSQL pool is required.')

  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '32kb', strict: true }))

  app.get('/api/health', async (_request, response) => {
    try {
      const result = await verifyDatabase(pool)
      response.status(result.ok ? 200 : 503).json({
        status: result.ok ? 'ok' : 'unhealthy',
        database: result.database,
        schema: result.schema,
        verified: result.counts,
        missing: result.missing,
      })
    } catch {
      response.status(503).json({ status: 'unhealthy', message: 'Database verification failed.' })
    }
  })

  app.use('/api', createMemberAuthRouter({ pool, sessionSecret: memberSessionSecret }))
  app.use('/api', createLibraryRouter(pool, librarianToken))
  app.use('/api', createAssistantRouter({ pool, ai: geminiClient, model: geminiModel, librarianToken, memberSessionSecret }))

  app.use('/api', (_request, response) => {
    response.status(404).json({ error: { code: 'not_found', message: 'API route not found.' } })
  })

  app.use((error, _request, response, _next) => {
    if (error?.type === 'entity.parse.failed') {
      return response.status(400).json({ error: { code: 'invalid_json', message: 'Request body must contain valid JSON.' } })
    }
    if (error?.type === 'entity.too.large') {
      return response.status(413).json({ error: { code: 'body_too_large', message: 'Request body is too large.' } })
    }
    console.error('API request failed.', error?.type ?? 'unknown_error')
    return response.status(500).json({ error: { code: 'internal_error', message: 'The request could not be completed.' } })
  })

  return app
}
