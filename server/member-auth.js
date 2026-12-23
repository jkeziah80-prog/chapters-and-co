import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Router } from 'express'

const scrypt = promisify(scryptCallback)
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const KEY_LENGTH = 32
const SESSION_COOKIE = 'chco_member_session'
const SESSION_TTL_SECONDS = 60 * 60
const DUMMY_SALT = Buffer.from('chapters-co-member-auth-dummy-salt', 'utf8')

export async function hashMemberPassword(password) {
  const salt = randomBytes(16)
  const derived = await scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS)
  return `scrypt$${SCRYPT_OPTIONS.N}$${SCRYPT_OPTIONS.r}$${SCRYPT_OPTIONS.p}$${salt.toString('base64url')}$${derived.toString('base64url')}`
}

export async function verifyMemberPassword(password, encodedHash) {
  const [algorithm, n, r, p, saltText, hashText, extra] = String(encodedHash || '').split('$')
  if (algorithm !== 'scrypt' || extra !== undefined || !/^\d+$/.test(n) || !/^\d+$/.test(r) || !/^\d+$/.test(p)) return false
  if (Number(n) !== SCRYPT_OPTIONS.N || Number(r) !== SCRYPT_OPTIONS.r || Number(p) !== SCRYPT_OPTIONS.p) return false
  const expected = Buffer.from(hashText || '', 'base64url')
  const salt = Buffer.from(saltText || '', 'base64url')
  if (expected.length !== KEY_LENGTH || salt.length < 16 || salt.length > 64) return false
  const derived = await scrypt(password, salt, expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: 64 * 1024 * 1024,
  })
  return timingSafeEqual(derived, expected)
}

function signSession(memberId, secret, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({
    sub: String(memberId),
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS,
  })).toString('base64url')
  const signature = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

function readSession(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 2048) return null
  const [payload, signature, extra] = token.split('.')
  if (!payload || !signature || extra !== undefined) return null
  const expected = createHmac('sha256', secret).update(payload).digest()
  let supplied
  try {
    supplied = Buffer.from(signature, 'base64url')
  } catch {
    return null
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    const memberId = Number(decoded.sub)
    if (!Number.isSafeInteger(memberId) || memberId < 1 || !Number.isInteger(decoded.exp) || decoded.exp <= Math.floor(now / 1000)) return null
    return memberId
  } catch {
    return null
  }
}

function sessionCookie(token, secure) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure ? '; Secure' : ''}`
}

function clearSessionCookie(secure) {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`
}

function cookieValue(request, name) {
  const prefix = `${name}=`
  const item = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix))
  return item ? item.slice(prefix.length) : null
}

export function getAuthenticatedMemberId(request, sessionSecret) {
  if (typeof sessionSecret !== 'string') return null
  const secret = Buffer.from(sessionSecret, 'base64url')
  if (secret.length < 32) return null
  return readSession(cookieValue(request, SESSION_COOKIE), secret)
}

class LoginRateLimiter {
  constructor({ maxPerMember = 5, maxPerIp = 30, windowMs = 15 * 60 * 1000 } = {}) {
    this.maxPerMember = maxPerMember
    this.maxPerIp = maxPerIp
    this.windowMs = windowMs
    this.buckets = new Map()
  }

  getDelay(key, limit, now) {
    const entry = this.buckets.get(key)
    if (!entry || entry.resetAt <= now) {
      this.buckets.delete(key)
      return 0
    }
    return entry.count >= limit ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : 0
  }

  recordFailure(keys, now) {
    if (this.buckets.size > 10000) {
      for (const [key, entry] of this.buckets) if (entry.resetAt <= now) this.buckets.delete(key)
    }
    for (const key of keys) {
      const current = this.buckets.get(key)
      if (!current || current.resetAt <= now) this.buckets.set(key, { count: 1, resetAt: now + this.windowMs })
      else current.count += 1
    }
  }

  clearMember(memberKey) {
    this.buckets.delete(memberKey)
  }
}

function validBody(body) {
  return body && typeof body === 'object' && !Array.isArray(body)
    && Object.keys(body).every((key) => key === 'memberNumber' || key === 'password')
    && typeof body.memberNumber === 'string' && body.memberNumber.trim().length >= 5
    && body.memberNumber.trim().length <= 80
    && typeof body.password === 'string' && body.password.length >= 1 && body.password.length <= 256
}

export function createMemberAuthRouter({ pool, sessionSecret, secureCookies = process.env.NODE_ENV === 'production', rateLimiter = new LoginRateLimiter() }) {
  if (!pool) throw new Error('A PostgreSQL pool is required for member authentication.')
  const router = Router()
  const secret = typeof sessionSecret === 'string' ? Buffer.from(sessionSecret, 'base64url') : Buffer.alloc(0)

  function requireMember(request, response, next) {
    if (secret.length < 32) return response.status(503).json({ error: { code: 'member_auth_not_configured', message: 'Member sign-in is not configured.' } })
    const memberId = readSession(cookieValue(request, SESSION_COOKIE), secret)
    if (!memberId) return response.status(401).json({ error: { code: 'member_auth_required', message: 'Please sign in again to continue.' } })
    request.authenticatedMemberId = memberId
    response.set('Cache-Control', 'private, no-store')
    return next()
  }

  router.post('/member/login', async (request, response) => {
    if (secret.length < 32) return response.status(503).json({ error: { code: 'member_auth_not_configured', message: 'Member sign-in is not configured.' } })
    if (!validBody(request.body)) return response.status(400).json({ error: { code: 'invalid_login', message: 'Enter a valid member number and password.' } })

    const memberNumber = request.body.memberNumber.trim().toUpperCase()
    const accountKey = `member:${memberNumber}`
    const ipKey = `ip:${request.ip || request.socket.remoteAddress || 'unknown'}`
    const now = Date.now()
    const retrySeconds = Math.max(rateLimiter.getDelay(accountKey, rateLimiter.maxPerMember, now), rateLimiter.getDelay(ipKey, rateLimiter.maxPerIp, now))
    if (retrySeconds) {
      response.set('Retry-After', String(retrySeconds))
      return response.status(429).json({ error: { code: 'login_rate_limited', message: 'Too many sign-in attempts. Please wait and try again.' } })
    }

    try {
      const result = await pool.query(
        `SELECT m.member_id, m.member_number, m.first_name, m.last_name, m.joined_at, m.status, c.password_hash
         FROM public.members AS m
         JOIN public.member_auth_credentials AS c ON c.member_id = m.member_id
         WHERE m.member_number = $1`,
        [memberNumber],
      )
      const member = result.rows[0]
      let passwordMatches = false
      if (member) passwordMatches = await verifyMemberPassword(request.body.password, member.password_hash)
      else await scrypt(request.body.password, DUMMY_SALT, KEY_LENGTH, SCRYPT_OPTIONS)

      if (!member || member.status !== 'active' || !passwordMatches) {
        rateLimiter.recordFailure([accountKey, ipKey], now)
        return response.status(401).json({ error: { code: 'invalid_credentials', message: 'Member number or password is incorrect.' } })
      }

      rateLimiter.clearMember(accountKey)
      response.set('Cache-Control', 'private, no-store')
      response.set('Set-Cookie', sessionCookie(signSession(member.member_id, secret), secureCookies))
      return response.json({ data: {
        member: {
          memberNumber: member.member_number,
          firstName: member.first_name,
          lastName: member.last_name,
          joinedAt: member.joined_at,
        },
      } })
    } catch {
      return response.status(503).json({ error: { code: 'member_sign_in_unavailable', message: 'Member sign-in is temporarily unavailable.' } })
    }
  })

  router.post('/member/logout', (_request, response) => {
    response.set('Cache-Control', 'private, no-store')
    response.set('Set-Cookie', clearSessionCookie(secureCookies))
    response.status(204).end()
  })

  router.get('/member/me', requireMember, async (request, response) => {
    try {
      const result = await pool.query(
        `SELECT member_number, first_name, last_name, joined_at
         FROM public.members WHERE member_id = $1 AND status = 'active'`,
        [request.authenticatedMemberId],
      )
      const member = result.rows[0]
      if (!member) return response.status(401).json({ error: { code: 'member_auth_required', message: 'Please sign in again to continue.' } })
      return response.json({ data: { member: {
        memberNumber: member.member_number,
        firstName: member.first_name,
        lastName: member.last_name,
        joinedAt: member.joined_at,
      } } })
    } catch {
      return response.status(503).json({ error: { code: 'member_data_unavailable', message: 'Member details are temporarily unavailable.' } })
    }
  })

  router.get('/member/borrowing', requireMember, async (request, response) => {
    try {
      const result = await pool.query(
        `SELECT s.borrow_record_id, b.book_id, b.title, s.borrowed_at, s.due_on,
                s.returned_at, s.return_status, s.is_overdue,
                COALESCE(author_data.authors, '[]'::jsonb) AS authors
         FROM public.borrow_record_status AS s
         JOIN public.members AS m ON m.member_id = s.member_id AND m.status = 'active'
         JOIN public.books AS b ON b.book_id = s.book_id
         LEFT JOIN LATERAL (
           SELECT jsonb_agg(a.display_name ORDER BY ba.author_order) AS authors
           FROM public.book_authors AS ba
           JOIN public.authors AS a ON a.author_id = ba.author_id
           WHERE ba.book_id = b.book_id
         ) AS author_data ON true
         WHERE s.member_id = $1
         ORDER BY s.borrowed_at DESC, s.borrow_record_id DESC
         LIMIT 100`,
        [request.authenticatedMemberId],
      )
      return response.json({ data: result.rows })
    } catch {
      return response.status(503).json({ error: { code: 'member_history_unavailable', message: 'Borrowing history is temporarily unavailable.' } })
    }
  })

  return router
}
