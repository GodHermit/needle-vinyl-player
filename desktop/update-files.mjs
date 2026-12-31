// Packs the built app for updating by itself: Needle-mac.zip, and Needle-mac.json that describes it.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const REPOSITORY = 'https://github.com/GodHermit/needle-vinyl-player'
const out = (name) => fileURLToPath(new URL(`out/${name}`, import.meta.url))
const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' })

const app = out('mac-arm64/Needle.app')
run('/usr/bin/codesign', '--verify', '--deep', '--strict', app)
// The same rule that main/updates.ts reads from the running app.
const certificate = /certificate leaf = H"([0-9a-f]+)"/.exec(run('/usr/bin/codesign', '-d', '-r-', app))?.[1]
if (!certificate) throw new Error('Needle.app is not signed with a certificate: is NEEDLE_CERTIFICATE set?')
const version = run('/usr/bin/plutil', '-extract', 'CFBundleShortVersionString', 'raw', `${app}/Contents/Info.plist`).trim()

const zip = out('Needle-mac.zip')
rmSync(zip, { force: true })
run('/usr/bin/ditto', '-c', '-k', '--sequesterRsrc', '--keepParent', app, zip)
const bytes = readFileSync(zip)

const update = {
  version,
  name: version,
  url: `${REPOSITORY}/releases/download/v${version}/Needle-mac.zip`,
  sha256: createHash('sha256').update(bytes).digest('hex'),
  size: bytes.length,
}
// The format of Squirrel, which installs it. `certificate` is only for Needle.
const feed = { currentRelease: version, certificate, releases: [{ version, updateTo: update }] }
writeFileSync(out('Needle-mac.json'), `${JSON.stringify(feed, null, 2)}\n`)
console.log(`Needle ${version}, signed with certificate ${certificate}`)
