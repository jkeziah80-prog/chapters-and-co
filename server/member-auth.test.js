import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createApp } from './app.js'
import { hashMemberPassword } from './member-auth.js'

const SESSION_SECRET = Buffer.alloc(48, 7).toString('base64url')
const MEMBERS = [
  { member_id: 11, member_number: 'CHCO-DEMO-V1-M-0001', first_name: 'Fictional', last_name: 'Reader One', joined_at: '2025-01-01', status: 'active' },
  { member_id: 22, member_number: 'CHCO-DEMO-V1-M-0002', first_name: 'Fictional', last_name: 'Reader Two', joined_at: '2025-01-02', status: 'active' },
]

async function withServer(pool, run) {
  const server = createServer(createApp({ pool, memberSessionSecret: SESSION_SECRET, librarianToken: 'test-librarian-token' }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try { await run(`http://127.0.0.1:${server.address().port}`) }
  finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) }
}

function makePool(credentials) {
  const queriedMemberIds = []
  return {
    queriedMemberIds,
    async query(sql, values = []) {
      if (sql.includes('JOIN public.member_auth_credentials')) {
        const member = MEMBERS.find((item) => item.member_number === values[0])
        return { rows: member ? [{ ...member, password_hash: credentials.get(member.member_id) }] : [] }
      }
      if (sql.includes('FROM public.members WHERE member_id')) {
        const member = MEMBERS.find((item) => item.member_id === Number(values[0]))
        return { rows: member ? [member] : [] }
      }
      if (sql.includes('FROM public.borrow_record_status')) {
        queriedMemberIds.push(Number(values[0]))
        return { rows: [{ borrow_record_id: Number(values[0]) * 10, title: `Fictional title ${values[0]}`, return_status: 'returned' }] }
      }
      return { rows: [] }
    },
  }
}

async function login(base, memberNumber, password) {
  const response = await fetch(`${base}/api/member/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ memberNumber, password }),
  })
  return { response, cookie: response.headers.get('set-cookie')?.split(';')[0] }
}

test('member login issues an HttpOnly SameSite session and member identity comes from it', async () => {
  const credentials = new Map([[11, await hashMemberPassword('fictional-password-one')]])
  const pool = makePool(credentials)
  await withServer(pool, async (base) => {
    const { response, cookie } = await login(base, MEMBERS[0].member_number, 'fictional-password-one')
    assert.equal(response.status, 200)
    assert.match(response.headers.get('set-cookie'), /HttpOnly/)
    assert.match(response.headers.get('set-cookie'), /SameSite=Strict/)
    const profile = await fetch(`${base}/api/member/me`, { headers: { cookie } })
    assert.equal(profile.status, 200)
    assert.equal((await profile.json()).data.member.memberNumber, MEMBERS[0].member_number)

    const history = await fetch(`${base}/api/member/borrowing?memberId=${MEMBERS[1].member_id}`, { headers: { cookie } })
    assert.equal(history.status, 200)
    assert.deepEqual(pool.queriedMemberIds, [MEMBERS[0].member_id])
  })
})

test('invalid credentials and tampered cookies do not authenticate', async () => {
  const credentials = new Map([[11, await hashMemberPassword('fictional-password-one')]])
  const pool = makePool(credentials)
  await withServer(pool, async (base) => {
    const badLogin = await login(base, MEMBERS[0].member_number, 'incorrect-password')
    assert.equal(badLogin.response.status, 401)
    const tampered = await fetch(`${base}/api/member/borrowing`, { headers: { cookie: 'chco_member_session=bad.token' } })
    assert.equal(tampered.status, 401)
    assert.equal(pool.queriedMemberIds.length, 0)
  })
})

test('member cannot use another member identity on librarian history route', async () => {
  const credentials = new Map([[11, await hashMemberPassword('fictional-password-one')]])
  const pool = makePool(credentials)
  await withServer(pool, async (base) => {
    const { cookie } = await login(base, MEMBERS[0].member_number, 'fictional-password-one')
    const response = await fetch(`${base}/api/members/${MEMBERS[1].member_id}/borrowing`, { headers: { cookie } })
    assert.equal(response.status, 401)
    assert.equal(pool.queriedMemberIds.length, 0)
  })
})

test('member login rate limit blocks attempts after five failures', async () => {
  const pool = makePool(new Map())
  await withServer(pool, async (base) => {
    let last
    for (let attempt = 0; attempt < 6; attempt += 1) last = await login(base, MEMBERS[0].member_number, 'incorrect-password')
    assert.equal(last.response.status, 429)
    assert.ok(Number(last.response.headers.get('retry-after')) > 0)
  })
})
