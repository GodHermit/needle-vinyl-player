import { app, autoUpdater, net } from 'electron'
import { execFile } from 'node:child_process'
import { access, constants } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { FoundUpdate } from '../../src/lib/desktop-bridge'

const NEWEST = 'https://api.github.com/repos/GodHermit/needle-vinyl-player/releases/latest'
const FILES = 'https://github.com/GodHermit/needle-vinyl-player/releases/download'
/** Added to a release some minutes after it is published, as the last file. Until then, there is nothing to download. */
const DISK_IMAGE = 'Needle-mac.dmg'
/** Made by desktop/update-files.mjs. */
const FEED = 'Needle-mac.json'
const TIMEOUT_MS = 15_000

interface Release {
  tag_name: string
  assets: { name: string; state: string }[]
}

/** The newer version that was found last, and where Squirrel can read about it if Needle can install it by itself. */
let found: { version: string; feed: string | null } | null = null
let download: { version: string; result: Promise<Outcome> } | null = null

function parse(version: string): number[] {
  const parts = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version)
  if (!parts) throw new Error(`Not a version: ${version}`)
  return parts.slice(1).map(Number)
}

function isNewer(version: number[], than: number[]): boolean {
  const different = version.findIndex((part, i) => part !== than[i])
  return different !== -1 && version[different] > than[different]
}

const ask = (url: string) =>
  net.fetch(url, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })

/** The certificate this app is signed with. Null for one that was built without it, which macOS cannot recognise again. */
async function ownCertificate(): Promise<string | null> {
  const { stdout } = await promisify(execFile)('/usr/bin/codesign', ['-d', '-r-', app.getPath('exe')])
  return /certificate leaf = H"([0-9a-f]+)"/.exec(stdout)?.[1] ?? null
}

/** Whether this user may replace the app. If not, macOS would ask for a password, perhaps while a record plays. */
async function mayReplaceApp(): Promise<boolean> {
  const bundle = join(app.getPath('exe'), '../../..')
  const allowed = [bundle, join(bundle, '..')].map((path) => access(path, constants.W_OK))
  return Promise.all(allowed).then(() => true, () => false)
}

/** Whether the new version has the same certificate. With another one, macOS would refuse to replace this app. */
async function hasOwnCertificate(feed: string): Promise<boolean> {
  const own = await ownCertificate().catch(() => null)
  if (!own) return false
  const response = await ask(feed)
  if (response.status === 404) return false
  if (!response.ok) throw new Error(`GitHub answered with ${response.status}`)
  return ((await response.json()) as { certificate?: unknown }).certificate === own
}

/** Asks GitHub for the newest version. Null if this is the newest; fails if GitHub does not tell. */
export async function findUpdate(): Promise<FoundUpdate | null> {
  // A test must not depend on what is published.
  if (process.env.NEEDLE_TEST) return null
  const response = await ask(NEWEST)
  if (!response.ok) throw new Error(`GitHub answered with ${response.status}`)
  const { tag_name, assets } = (await response.json()) as Release
  const parts = parse(tag_name)
  const version = parts.join('.')
  const has = (file: string) => assets.some(({ name, state }) => name === file && state === 'uploaded')
  if (!has(DISK_IMAGE) || !isNewer(parts, parse(app.getVersion()))) return (found = null)
  const feed = `${FILES}/v${version}/${FEED}`
  const byItself = has(FEED) && (await mayReplaceApp()) && (await hasOwnCertificate(feed))
  found = { version, feed: byItself ? feed : null }
  return { version, byItself }
}

// Without anybody listening, an error would end the app.
autoUpdater.on('error', () => {})

/** What became of a download. Only a `refused` one is not worth trying again. */
type Outcome = 'ready' | 'refused' | 'broken'

/** Downloads the app and lets macOS check its signature. Fails without internet. */
function fetchApp(feed: string): Promise<Outcome> {
  return new Promise<Outcome>((resolve, reject) => {
    const settle = (end: () => void) => () => {
      autoUpdater.off('update-downloaded', ready).off('update-not-available', none).off('error', failed)
      end()
    }
    const ready = settle(() => resolve('ready'))
    const none = settle(() => resolve('broken'))
    const failed = (error: Error & { domain?: string }) =>
      settle(() => {
        if (error.domain === 'NSURLErrorDomain') reject(error)
        else resolve(error.domain === 'SQRLCodeSignatureErrorDomain' ? 'refused' : 'broken')
      })()
    autoUpdater.on('update-downloaded', ready).on('update-not-available', none).on('error', failed)
    autoUpdater.setFeedURL({ url: feed, serverType: 'json' })
    autoUpdater.checkForUpdates()
  })
}

/**
 * Downloads the version that was found, once. It is installed when Needle quits.
 * False if it cannot be installed, so that it has to be downloaded by hand; fails if the internet does.
 */
export async function downloadUpdate(): Promise<boolean> {
  if (!found?.feed) return false
  const { version, feed } = found
  if (download?.version !== version) {
    const before = download?.result.catch(() => {})
    const result = Promise.resolve(before).then(() => fetchApp(feed))
    const started = (download = { version, result })
    const forget = () => {
      if (download === started) download = null
    }
    result.then((outcome) => outcome === 'broken' && forget(), forget)
  }
  return (await download!.result) === 'ready'
}

/** Closes Needle, and opens the new version. */
export const installUpdate = () => autoUpdater.quitAndInstall()
