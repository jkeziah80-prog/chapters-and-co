import 'dotenv/config'
import { createCipheriv, randomBytes } from 'node:crypto'
import { unlinkSync, readFileSync, appendFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
import { hashMemberPassword } from '../server/member-auth.js'

const { Client } = pg
const projectRoot = process.cwd()
const envPath = join(projectRoot, '.env')

function ensureSecret(name, bytes) {
  if (process.env[name]) return process.env[name]
  const value = randomBytes(bytes).toString('base64url')
  const current = readFileSync(envPath, 'utf8')
  const prefix = current.endsWith('\n') || current.length === 0 ? '' : '\n'
  appendFileSync(envPath, `${prefix}${name}=${value}\n`, { encoding: 'utf8', mode: 0o600 })
  process.env[name] = value
  return value
}

async function mapWithLimit(items, limit, worker) {
  const output = new Array(items.length)
  let cursor = 0
  async function run() {
    while (true) {
      const index = cursor++
      if (index >= items.length) return
      output[index] = await worker(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: limit }, run))
  return output
}

function makeEncryptedBundle(credentials, encodedKey) {
  const key = Buffer.from(encodedKey, 'base64url')
  if (key.length !== 32) throw new Error('Credential bundle encryption key is invalid.')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const plaintext = Buffer.from(JSON.stringify({ version: 1, credentials }), 'utf8')
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return JSON.stringify({
    version: 1,
    algorithm: 'aes-256-gcm',
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    ciphertext: ciphertext.toString('base64url'),
  })
}

async function main() {
  const sessionSecret = ensureSecret('MEMBER_SESSION_SECRET', 48)
  const bundleKey = ensureSecret('MEMBER_CREDENTIAL_BUNDLE_KEY', 32)
  if (Buffer.from(sessionSecret, 'base64url').length < 32) throw new Error('Member session secret is too short.')
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.')

  let connectionString = process.env.MEMBER_AUTH_DATABASE_URL || process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is required.')
  if (!process.env.MEMBER_AUTH_DATABASE_URL) {
    const databaseUrl = new URL(connectionString)
    databaseUrl.hostname = databaseUrl.hostname.replace('-pooler.', '.')
    connectionString = databaseUrl.toString()
  }
  const client = new Client({ connectionString, connectionTimeoutMillis: 15000 })
  let bundlePath
  let transactionOpen = false
  try {
    await client.connect()
    const preflight = await client.query(
      `SELECT current_database() AS database_name,
              to_regclass('public.member_auth_credentials') IS NOT NULL AS table_exists,
              count(*) AS member_count,
              count(*) FILTER (WHERE member_number LIKE 'CHCO-DEMO-V1-M-%') AS seeded_count
       FROM public.members`,
    )
    const state = preflight.rows[0]
    if (state.database_name !== 'neondb') throw new Error('Refusing to provision credentials outside neondb.')
    if (state.table_exists) throw new Error('member_auth_credentials already exists; refusing to replace or repopulate it.')
    if (Number(state.member_count) !== 1000 || Number(state.seeded_count) !== 1000) {
      throw new Error('Expected exactly 1,000 seeded demo members before provisioning.')
    }

    const members = await client.query(
      `SELECT member_id, member_number FROM public.members
       WHERE member_number LIKE 'CHCO-DEMO-V1-M-%' ORDER BY member_number`,
    )
    if (members.rows.length !== 1000) throw new Error('Seeded member preflight count changed.')

    const credentials = await mapWithLimit(members.rows, 4, async (member) => {
      const password = randomBytes(18).toString('base64url')
      const passwordHash = await hashMemberPassword(password)
      return { memberId: member.member_id, memberNumber: member.member_number, password, passwordHash }
    })
    const bundle = makeEncryptedBundle(credentials.map(({ memberNumber, password }) => ({ memberNumber, password })), bundleKey)
    bundlePath = join(tmpdir(), `chapters-co-member-credentials-${Date.now()}-${randomBytes(4).toString('hex')}.enc`)

    const migration = readFileSync(join(projectRoot, 'database', 'member_auth.sql'), 'utf8')
    await client.query('BEGIN')
    transactionOpen = true
    await client.query(migration)
    for (let start = 0; start < credentials.length; start += 100) {
      const batch = credentials.slice(start, start + 100)
      const values = []
      const slots = batch.map((credential, index) => {
        const first = index * 2 + 1
        values.push(credential.memberId, credential.passwordHash)
        return `($${first}, $${first + 1})`
      })
      await client.query(
        `INSERT INTO public.member_auth_credentials (member_id, password_hash) VALUES ${slots.join(', ')}`,
        values,
      )
    }
    const postflight = await client.query(
      `SELECT count(*) AS credential_count,
              count(*) FILTER (WHERE password_hash NOT LIKE 'scrypt$%') AS invalid_hash_count
       FROM public.member_auth_credentials`,
    )
    if (Number(postflight.rows[0].credential_count) !== 1000 || Number(postflight.rows[0].invalid_hash_count) !== 0) {
      throw new Error('Credential postflight did not match the expected 1,000 salted scrypt hashes.')
    }

    const bundleTmpPath = `${bundlePath}.pending`
    const { writeFileSync, renameSync } = await import('node:fs')
    writeFileSync(bundleTmpPath, bundle, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    chmodSync(bundleTmpPath, 0o600)
    renameSync(bundleTmpPath, bundlePath)
    await client.query('COMMIT')
    transactionOpen = false
    process.stdout.write(JSON.stringify({ status: 'provisioned', credentials: 1000, database: state.database_name, bundlePath }) + '\n')
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK').catch(() => {})
    if (bundlePath) {
      try { unlinkSync(bundlePath) } catch {}
      try { unlinkSync(`${bundlePath}.pending`) } catch {}
    }
    throw error
  } finally {
    await client.end().catch(() => {})
  }
}

main().catch((error) => {
  const cause = error?.cause
  const codes = Array.isArray(error?.errors) ? error.errors.map((item) => item?.code).filter(Boolean) : []
  process.stderr.write(`Member credential provisioning failed (${error?.name || 'Error'}${error?.code ? `/${error.code}` : ''}${cause?.code ? `/cause:${cause.code}` : ''}${codes.length ? `/causes:${codes.join(',')}` : ''}).\n`)
  process.exitCode = 1
})
