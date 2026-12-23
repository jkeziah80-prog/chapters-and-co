import 'dotenv/config'
import { createDecipheriv } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const [bundlePath, suppliedMemberNumber] = process.argv.slice(2)

function decryptBundle() {
  const key = Buffer.from(process.env.MEMBER_CREDENTIAL_BUNDLE_KEY || '', 'base64url')
  if (key.length !== 32) throw new Error('Credential bundle key is not configured.')
  if (!bundlePath || !suppliedMemberNumber) throw new Error('Usage: node scripts/copy-demo-member-password.js <encrypted-bundle-path> <member-number>')
  const envelope = JSON.parse(readFileSync(bundlePath, 'utf8'))
  if (envelope.version !== 1 || envelope.algorithm !== 'aes-256-gcm') throw new Error('Unsupported credential bundle format.')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64url'))
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64url')),
    decipher.final(),
  ])
  const data = JSON.parse(plaintext.toString('utf8'))
  const member = data.credentials?.find((entry) => entry.memberNumber === suppliedMemberNumber.trim().toUpperCase())
  if (!member?.password) throw new Error('No credential was found for that member number.')
  return member.password
}

try {
  const password = decryptBundle()
  if (process.platform !== 'win32') throw new Error('Clipboard handoff is configured for Windows.')
  const result = spawnSync('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    '$value = [Console]::In.ReadToEnd(); Set-Clipboard -Value $value',
  ], { input: password, encoding: 'utf8', windowsHide: true })
  if (result.status !== 0) throw new Error('Could not copy the credential to the clipboard.')
  process.stdout.write('The selected member password was copied to the clipboard.\n')
} catch (error) {
  process.stderr.write(`Credential handoff failed: ${error.message}\n`)
  process.exitCode = 1
}
