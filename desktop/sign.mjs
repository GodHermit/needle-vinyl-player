// Signs the app: with the certificate of Needle if it is given, or else for this Mac only.
// electron-builder itself accepts only certificates that Apple has issued or that this Mac trusts.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { signAsync } from '@electron/osx-sign'

function security(...args) {
  try {
    return execFileSync('/usr/bin/security', args, { encoding: 'utf8', stdio: 'pipe' })
  } catch (error) {
    // Its own message would show the password.
    throw new Error(`security ${args[0]} failed: ${error.stderr}`)
  }
}

export default async function sign(options) {
  const { NEEDLE_CERTIFICATE: certificate, NEEDLE_CERTIFICATE_PASSWORD: password = '' } = process.env
  if (!certificate) return signAsync(options)

  // A keychain of its own, only for as long as this takes.
  const folder = mkdtempSync(join(tmpdir(), 'needle-sign-'))
  const keychain = join(folder, 'needle.keychain')
  const file = join(folder, 'needle.p12')
  const secret = randomUUID()
  try {
    writeFileSync(file, Buffer.from(certificate, 'base64'))
    security('create-keychain', '-p', secret, keychain)
    security('unlock-keychain', '-p', secret, keychain)
    security('set-keychain-settings', keychain)
    // Before macOS 27, codesign finds nothing in a keychain that is not in this list. Deleting it takes it out again.
    const others = [...security('list-keychains', '-d', 'user').matchAll(/"(.+)"/g)].map(([, path]) => path)
    security('list-keychains', '-d', 'user', '-s', keychain, ...others)
    security('import', file, '-k', keychain, '-P', password.trim(), '-T', '/usr/bin/codesign')
    security('set-key-partition-list', '-S', 'apple-tool:,apple:', '-s', '-k', secret, keychain)
    const identity = /\b[0-9A-F]{40}\b/.exec(security('find-identity', keychain))?.[0]
    if (!identity) throw new Error('There is no certificate with a key in NEEDLE_CERTIFICATE')
    await signAsync({ ...options, identity, keychain })
  } finally {
    try {
      security('delete-keychain', keychain)
    } catch {
      // It was not created.
    }
    rmSync(folder, { recursive: true, force: true })
  }
}
