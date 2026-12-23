import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createApp } from './app.js'
import { hashMemberPassword } from './member-auth.js'

async function withServer(options, run) {
  const server = createServer(createApp(options))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    await run(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
}

function textAi(answer) {
  return { models: { generateContent: async () => ({ text: answer }) } }
}

async function readSseEvents(response) {
  const text = await response.text()
  return text.split(/\r?\n\r?\n/).filter(Boolean).map((block) => ({
    event: block.split(/\r?\n/).find((line) => line.startsWith('event:'))?.slice(6).trim(),
    data: JSON.parse(block.split(/\r?\n/).find((line) => line.startsWith('data:'))?.slice(5).trim() || 'null'),
  }))
}

test('Gemini availability tool is fulfilled from book_availability using a SQL parameter', async () => {
  const calls = []
  const ai = { models: { generateContent: async ({ contents, config }) => {
    calls.push({ contents, config })
    if (calls.length === 1) {
      return {
        functionCalls: [{ name: 'get_book_availability', args: { title: 'Dune' } }],
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_book_availability', args: { title: 'Dune' } } }] } }],
      }
    }
    return { text: 'Dune has 2 available copies according to the live library database.' }
  } } }
  let sqlCall
  const pool = { query: async (sql, values) => { sqlCall = { sql, values }; return { rows: [{ title: 'Dune', available_copies: 2 }] } } }
  await withServer({ pool, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Do you have Dune?' }] }),
    })
    assert.equal(response.status, 200)
    assert.match((await response.json()).answer, /2 available copies/)
  })
  assert.match(sqlCall.sql, /JOIN book_availability/)
  assert.deepEqual(sqlCall.values, ['Dune', null, 5, 0])
  assert.equal(calls.length, 2)
  assert.ok(calls[1].contents.at(-1).parts[0].functionResponse)
  assert.equal(calls[0].config.tools[0].functionDeclarations.some((tool) => tool.name === 'get_member_borrowing_history'), false)
})

test('member history questions are denied before Gemini or database access without librarian auth', async () => {
  let modelCalled = false
  let databaseCalled = false
  const pool = { query: async () => { databaseCalled = true; return { rows: [] } } }
  const ai = { models: { generateContent: async () => { modelCalled = true; return { text: 'should not happen' } } } }
  await withServer({ pool, geminiClient: ai, librarianToken: 'secret-test-token' }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Show member M-100 borrowing history' }] }),
    })
    assert.equal(response.status, 403)
    assert.equal((await response.json()).error.code, 'member_auth_required')
  })
  assert.equal(modelCalled, false)
  assert.equal(databaseCalled, false)
})

test('librarian-authenticated history uses the exact member number and existing status view', async () => {
  let sqlCall
  let modelCalls = 0
  const ai = { models: { generateContent: async ({ config }) => {
    modelCalls += 1
    if (modelCalls === 1 && config.tools[0].functionDeclarations.some((tool) => tool.name === 'get_member_borrowing_history')) {
      return {
        functionCalls: [{ name: 'get_member_borrowing_history', args: { memberNumber: 'M-100' } }],
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_member_borrowing_history', args: { memberNumber: 'M-100' } } }] } }],
      }
    }
    return { text: 'The database has no borrowing history for member M-100.' }
  } } }
  const pool = { query: async (sql, values) => { sqlCall = { sql, values }; return { rows: [] } } }
  await withServer({ pool, geminiClient: ai, librarianToken: 'secret-test-token' }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { authorization: 'Bearer secret-test-token', 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Show member M-100 borrowing history' }] }),
    })
    assert.equal(response.status, 200)
    assert.match((await response.json()).answer, /no borrowing history/)
  })
  assert.match(sqlCall.sql, /borrow_record_status/)
  assert.deepEqual(sqlCall.values, ['M-100'])
})

test('chat route reports missing Gemini configuration', async () => {
  await withServer({ pool: { query: async () => ({ rows: [] }) }, geminiClient: null }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Is Dune available?' }] }),
    })
    assert.equal(response.status, 503)
    assert.equal((await response.json()).error.code, 'gemini_not_configured')
  })
})

test('AI-to-AI conversation alternates personas for exactly three bounded pairs', async () => {
  const calls = []
  const ai = { models: { generateContent: async (request) => {
    calls.push(request)
    return { text: calls.length % 2 ? 'Chapter opens with a question about favorite reading rituals.' : 'Gemini replies warmly and asks what the library is reading lately.' }
  } } }
  await withServer({ pool: { query: async () => ({ rows: [] }) }, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/ai-conversation`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ maxPairs: 99 }),
    })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type'), /text\/event-stream/)
    const events = await readSseEvents(response)
    const turns = events.filter(({ event }) => event === 'turn').map(({ data }) => data)
    assert.equal(events.at(-1).event, 'done')
    assert.equal(events.at(-1).data.pairs, 3)
    assert.equal(turns.length, 6)
    assert.deepEqual(turns.map((message) => message.speaker), ['chapter', 'gemini', 'chapter', 'gemini', 'chapter', 'gemini'])
    assert.equal(calls.length, 6)
    assert.match(calls[0].config.systemInstruction, /warm, curious library host/)
    assert.match(calls[1].config.systemInstruction, /thoughtful, curious reader/)
    assert.match(calls[1].contents[0].parts[0].text, /Chapter Assistant:/)
  })
})

test('AI-to-AI library facts use existing read-only Neon tools and tool results', async () => {
  let queryCall
  let modelCalls = 0
  const ai = { models: { generateContent: async ({ config }) => {
    modelCalls += 1
    if (modelCalls === 1) {
      assert.ok(config.tools[0].functionDeclarations.some((tool) => tool.name === 'search_books'))
      return {
        functionCalls: [{ name: 'search_books', args: { query: 'nature' } }],
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'search_books', args: { query: 'nature' } } }] } }],
      }
    }
    return { text: modelCalls === 2 ? 'I found one nature title in the live catalogue.' : 'That sounds like a lovely reading choice.' }
  } } }
  const pool = { query: async (sql, values) => { queryCall = { sql, values }; return { rows: [{ book_id: 11, title: 'A Fictional Nature Guide', authors: [], categories: [{ name: 'Nature' }], available_copies: 1 }] } } }
  await withServer({ pool, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/ai-conversation`, { method: 'POST' })
    assert.equal(response.status, 200)
    const events = await readSseEvents(response)
    assert.equal(events.at(-1).data.databaseQueried, true)
    assert.match(events.find(({ event, data }) => event === 'turn' && data.speaker === 'chapter').data.text, /nature title/)
  })
  assert.match(queryCall.sql, /book_availability/)
  assert.equal(queryCall.values[0], 'nature')
})

test('AI-to-AI conversation returns a safe upstream error and supports cancellation', async () => {
  await withServer({
    pool: { query: async () => ({ rows: [] }) },
    geminiClient: { models: { generateContent: async () => { throw Object.assign(new Error('private upstream details'), { status: 503 }) } } },
  }, async (base) => {
    const response = await fetch(`${base}/api/assistant/ai-conversation`, { method: 'POST' })
    assert.equal(response.status, 200)
    const events = await readSseEvents(response)
    assert.equal(events.at(-1).event, 'error')
    assert.equal(events.at(-1).data.code, 'conversation_unavailable')
    assert.doesNotMatch(JSON.stringify(events), /private upstream details/)
  })

  let generationSignal
  await withServer({
    pool: { query: async () => ({ rows: [] }) },
    geminiClient: { models: { generateContent: async ({ config }) => new Promise((_resolve, reject) => {
      generationSignal = config.abortSignal
      config.abortSignal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })
    }) } },
  }, async (base) => {
    const controller = new AbortController()
    const response = await fetch(`${base}/api/assistant/ai-conversation`, { method: 'POST', signal: controller.signal })
    const reader = response.body.getReader()
    await reader.read()
    for (let attempt = 0; attempt < 20 && !generationSignal; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 5))
    assert.ok(generationSignal)
    const pendingRead = reader.read()
    controller.abort()
    await assert.rejects(pendingRead, { name: 'AbortError' })
    for (let attempt = 0; attempt < 20 && !generationSignal.aborted; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 5))
    assert.equal(generationSignal.aborted, true)
  })
})

test('AI-to-AI conversation streams Chapter before Gemini has finished generating', async () => {
  let calls = 0
  let releaseGemini
  let notifyGeminiStarted
  const geminiStarted = new Promise((resolve) => { notifyGeminiStarted = resolve })
  const ai = { models: { generateContent: async () => {
    calls += 1
    if (calls === 1) return { text: 'Chapter opens the conversation.' }
    if (calls === 2) {
      notifyGeminiStarted()
      return new Promise((resolve) => { releaseGemini = () => resolve({ text: 'Gemini replies after a pause.' }) })
    }
    return { text: 'The speakers continue their exchange.' }
  } } }
  await withServer({ pool: { query: async () => ({ rows: [] }) }, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/ai-conversation`, { method: 'POST' })
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let streamed = ''
    await geminiStarted
    while (!/event: turn\ndata: \{"speaker":"chapter"/.test(streamed)) {
      const next = await Promise.race([
        reader.read(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Chapter turn was not streamed promptly.')), 1000)),
      ])
      streamed += decoder.decode(next.value || new Uint8Array(), { stream: !next.done })
      assert.equal(next.done, false)
    }
    assert.equal(calls, 2)
    assert.match(streamed, /Chapter opens the conversation/)
    releaseGemini()
    let finished = false
    while (!finished) {
      const next = await reader.read()
      streamed += decoder.decode(next.value || new Uint8Array(), { stream: !next.done })
      finished = next.done
    }
    assert.match(streamed, /Gemini replies after a pause/)
    assert.match(streamed, /event: done/)
  })
})

test('Gemini cannot answer a library availability fact without a database tool result', async () => {
  const pool = { query: async () => ({ rows: [] }) }
  await withServer({ pool, geminiClient: textAi('Dune is available.') }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Is Dune available?' }] }),
    })
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.equal(payload.databaseQueried, false)
    assert.match(payload.answer, /could not verify that from the live library database/)
  })
})

test('nature book search retries a transient Gemini 503 and is grounded in the Neon query', async () => {
  let modelCalls = 0
  const ai = { models: { generateContent: async () => {
    modelCalls += 1
    if (modelCalls === 1) throw Object.assign(new Error('temporary upstream failure'), { status: 503 })
    if (modelCalls === 2) {
      return {
        functionCalls: [{ name: 'search_books', args: { query: 'nature' } }],
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'search_books', args: { query: 'nature' } } }] } }],
      }
    }
    return { text: 'I found one nature book in the live library catalogue.' }
  } } }
  let queryCall
  const pool = { query: async (sql, values) => {
    queryCall = { sql, values }
    return { rows: [{ book_id: 81, title: 'Fictional Nature Title', available_copies: 2, authors: [], categories: [{ name: 'Nature' }] }] }
  } }
  await withServer({ pool, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Find books about nature' }] }),
    })
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.equal(payload.databaseQueried, true)
    assert.match(payload.answer, /nature book/)
    assert.equal(modelCalls, 3)
  })
  assert.match(queryCall.sql, /book_availability/)
  assert.equal(queryCall.values[0], 'nature')
})

test('recommendations return distinct series and diverse matching catalogue records', async () => {
  const candidates = [
    { book_id: 1, title: 'The Shared Road (Volume 1)', categories: [{ name: 'Nature' }], authors: [{ name: 'Author A' }] },
    { book_id: 2, title: 'The Shared Road (Volume 2)', categories: [{ name: 'Nature' }], authors: [{ name: 'Author A' }] },
    { book_id: 3, title: 'The Shared Road (Volume 3)', categories: [{ name: 'Nature' }], authors: [{ name: 'Author A' }] },
    { book_id: 4, title: 'A Different Field Guide', categories: [{ name: 'Essays' }], authors: [{ name: 'Author B' }] },
    { book_id: 5, title: 'The Quiet Coast', categories: [{ name: 'Fiction' }], authors: [{ name: 'Author C' }] },
    { book_id: 6, title: 'Small Wild Places', categories: [{ name: 'Travel' }], authors: [{ name: 'Author D' }] },
  ]
  let queryCall
  const ai = { models: { generateContent: async ({ contents }) => {
    if (contents.at(-1).parts[0].functionResponse) {
      const books = contents.at(-1).parts[0].functionResponse.response.books
      assert.equal(books.length, 4)
      assert.equal(books.filter((book) => book.title.startsWith('The Shared Road')).length, 1)
      assert.equal(new Set(books.map((book) => book.categories[0].name)).size, 4)
      return { text: 'Here are four diverse books from the live catalogue.' }
    }
    return {
      functionCalls: [{ name: 'recommend_books', args: { query: 'nature' } }],
      candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'recommend_books', args: { query: 'nature' } } }] } }],
    }
  } } }
  const pool = { query: async (sql, values) => { queryCall = { sql, values }; return { rows: candidates } } }
  await withServer({ pool, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Recommend diverse nature books.' }] }),
    })
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.equal(payload.databaseQueried, true)
  })
  assert.equal(queryCall.values[0], 'nature')
  assert.equal(queryCall.values[2], 100)
})

test('book details preserve missing descriptions instead of inventing one', async () => {
  let detailsFromTool
  const ai = { models: { generateContent: async ({ contents }) => {
    const functionResponse = contents.at(-1).parts?.[0]?.functionResponse
    if (functionResponse) {
      detailsFromTool = functionResponse.response.book
      return { text: 'The catalogue lists the title, author, publisher, year, and category. No description is available in the catalogue.' }
    }
    return {
      functionCalls: [{ name: 'get_book_details', args: { title: 'A Quiet Catalogue Title' } }],
      candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_book_details', args: { title: 'A Quiet Catalogue Title' } } }] } }],
    }
  } } }
  const pool = { query: async () => ({ rows: [{
    title: 'A Quiet Catalogue Title', authors: [{ name: 'Fictional Author' }], publisher: 'Copper Finch Books',
    publication_year: 2022, categories: [{ name: 'Nature' }], description: null,
    total_copies: 4, active_borrowings: 1, available_copies: 3,
  }] }) }
  await withServer({ pool, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Tell me about A Quiet Catalogue Title.' }] }),
    })
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.equal(payload.databaseQueried, true)
    assert.match(payload.answer, /No description is available/)
  })
  assert.deepEqual(detailsFromTool, {
    title: 'A Quiet Catalogue Title',
    authors: ['Fictional Author'],
    publisher: 'Copper Finch Books',
    publication_year: 2022,
    categories: ['Nature'],
    description: null,
    total_copies: 4,
    active_borrowings: 1,
    available_copies: 3,
  })
})

test('book detail follow-ups are grounded using earlier conversation context', async () => {
  let queryValues
  const ai = { models: { generateContent: async ({ contents }) => {
    const isFunctionReply = contents.some((content) => content.parts?.some((part) => part.functionResponse))
    if (isFunctionReply) return { text: 'The catalogue has no description for this title.' }
    const userText = contents.filter((content) => content.role === 'user' && content.parts?.some((part) => part.text)).at(-1)?.parts[0].text
    if (/recommend a nature book/i.test(userText || '')) {
      return {
        functionCalls: [{ name: 'recommend_books', args: { query: 'nature' } }],
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'recommend_books', args: { query: 'nature' } } }] } }],
      }
    }
    return {
      functionCalls: [{ name: 'get_book_details', args: { title: 'The First Nature Book' } }],
      candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_book_details', args: { title: 'The First Nature Book' } } }] } }],
    }
  } } }
  const pool = { query: async (_sql, values) => {
    queryValues = values
    return { rows: [{ title: 'The First Nature Book', authors: [], categories: [], description: null }] }
  } }
  await withServer({ pool, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [
        { role: 'user', content: 'Recommend a nature book.' },
        { role: 'assistant', content: 'The first one is The First Nature Book.' },
        { role: 'user', content: 'Tell me more about the first one.' },
      ] }),
    })
    assert.equal(response.status, 200)
    assert.equal((await response.json()).databaseQueried, true)
  })
  assert.equal(queryValues[0], 'The First Nature Book')
})

test('an authenticated member chatbot can read only the session member history', async () => {
  const memberNumber = 'CHCO-DEMO-V1-M-0001'
  const memberPassword = 'fictional-member-test-password'
  const passwordHash = await hashMemberPassword(memberPassword)
  const memberSessionSecret = Buffer.alloc(48, 4).toString('base64url')
  const toolCalls = []
  const ai = { models: { generateContent: async ({ config }) => {
    toolCalls.push(config.tools[0].functionDeclarations.map((tool) => tool.name))
    if (toolCalls.length === 1) {
      assert.ok(toolCalls[0].includes('get_my_borrowing_history'))
      assert.ok(!toolCalls[0].includes('get_member_borrowing_history'))
      return {
        functionCalls: [{ name: 'get_my_borrowing_history', args: {} }],
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_my_borrowing_history', args: {} } }] } }],
      }
    }
    return { text: 'The live database shows one current loan.' }
  } } }
  const queries = []
  const pool = { query: async (sql, values = []) => {
    queries.push({ sql, values })
    if (sql.includes('JOIN public.member_auth_credentials')) {
      return { rows: [{ member_id: 41, member_number: memberNumber, first_name: 'Fictional', last_name: 'Reader', joined_at: '2025-01-01', status: 'active', password_hash: passwordHash }] }
    }
    if (sql.includes('FROM public.members AS m')) {
      return { rows: [{ records: [{ title: 'Fictional seeded title', return_status: 'borrowed' }] }] }
    }
    return { rows: [] }
  } }
  await withServer({ pool, geminiClient: ai, memberSessionSecret, librarianToken: 'test-librarian-token' }, async (base) => {
    const login = await fetch(`${base}/api/member/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ memberNumber, password: memberPassword }),
    })
    assert.equal(login.status, 200)
    const cookie = login.headers.get('set-cookie').split(';')[0]
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Show my current borrowing history and due dates.' }] }),
    })
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.equal(payload.databaseQueried, true)
    assert.match(payload.answer, /one current loan/)

    const otherMember = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Show borrowing history for member CHCO-DEMO-V1-M-0002.' }] }),
    })
    assert.equal(otherMember.status, 403)
    assert.equal(toolCalls.length, 2)
  })
  const ownHistoryQuery = queries.find(({ sql }) => sql.includes('WHERE m.member_id = $1 AND m.status = \'active\''))
  assert.deepEqual(ownHistoryQuery.values, [41])
})

test('chat reports a database tool failure without returning a model answer', async () => {
  const ai = { models: { generateContent: async () => ({
    functionCalls: [{ name: 'search_books', args: { query: 'Dune' } }],
    candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'search_books', args: { query: 'Dune' } } }] } }],
  }) } }
  const pool = { query: async () => { throw Object.assign(new Error('database unavailable'), { code: 'ECONNREFUSED' }) } }
  await withServer({ pool, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Search the catalogue for Dune.' }] }),
    })
    assert.equal(response.status, 502)
    assert.equal((await response.json()).error.code, 'assistant_unavailable')
  })
})

test('chat reports Gemini connection failures with a safe service error', async () => {
  const ai = { models: { generateContent: async () => { throw Object.assign(new Error('upstream unavailable'), { status: 503 }) } } }
  await withServer({ pool: { query: async () => ({ rows: [] }) }, geminiClient: ai }, async (base) => {
    const response = await fetch(`${base}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Recommend a book.' }] }),
    })
    assert.equal(response.status, 502)
    assert.equal((await response.json()).error.code, 'assistant_unavailable')
  })
})

\n