import type { EventEmitter } from 'node:events'
import { beforeEach, expect, it, vi } from 'vitest'

const squirrel = vi.hoisted(() => ({ setFeedURL: vi.fn(), checkForUpdates: vi.fn(), quitAndInstall: vi.fn() }))
const world = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  return { fetch: vi.fn(), codesign: vi.fn(), access: vi.fn(), updater: new EventEmitter() as EventEmitter }
})
vi.mock('electron', () => ({
  app: { getVersion: () => '26.53.8', getPath: () => '/Applications/Needle.app/Contents/MacOS/Needle' },
  net: { fetch: world.fetch },
  autoUpdater: Object.assign(world.updater, squirrel),
}))
vi.mock('node:fs/promises', () => ({ access: world.access, constants: { W_OK: 2 } }))
vi.mock('node:child_process', () => ({
  execFile: (_file: string, _args: string[], done: (error: Error | null, out: { stdout: string }) => void) =>
    done(null, { stdout: world.codesign() }),
}))

const OWN = 'a'.repeat(40)
const FILES = ['Needle-mac.zip', 'Needle-mac.json', 'Needle-mac.dmg']

function publish(tag_name: string, { files = FILES, state = 'uploaded', certificate = OWN } = {}) {
  const assets = files.map((name) => ({ name, state }))
  world.fetch.mockImplementation(async (url: string) =>
    Response.json(url.startsWith('https://api.github.com/') ? { tag_name, assets } : { certificate }),
  )
}

async function open() {
  vi.resetModules()
  world.updater.removeAllListeners()
  return import('../main/updates')
}

beforeEach(() => {
  vi.clearAllMocks()
  world.access.mockResolvedValue(undefined)
  vi.stubEnv('NEEDLE_TEST', undefined)
  world.codesign.mockReturnValue(`designated => identifier "com.olehproidakov.needle" and certificate leaf = H"${OWN}"\n`)
})

it.each([
  ['v26.53.9', '26.53.9'],
  ['v26.53.10', '26.53.10'],
  ['v27.1.1', '27.1.1'],
  ['v26.53.8', undefined],
  ['v26.53.7', undefined],
  ['v26.9.20', undefined],
  ['v25.60.60', undefined],
])('for %s, offers %s', async (tag, offered) => {
  publish(tag)
  expect((await (await open()).findUpdate())?.version).toBe(offered)
})

it('waits until the app can be downloaded', async () => {
  const { findUpdate } = await open()
  publish('v27.1.1', { files: FILES.slice(0, 2) })
  expect(await findUpdate()).toBeNull()
  publish('v27.1.1', { state: 'starter' })
  expect(await findUpdate()).toBeNull()
})

it('fails if GitHub does not tell', async () => {
  const { findUpdate } = await open()
  world.fetch.mockRejectedValue(new Error('net::ERR_INTERNET_DISCONNECTED'))
  await expect(findUpdate()).rejects.toThrow('DISCONNECTED')
  world.fetch.mockResolvedValue(new Response('{}', { status: 403 }))
  await expect(findUpdate()).rejects.toThrow('403')
  publish('nightly')
  await expect(findUpdate()).rejects.toThrow('nightly')
})

it('installs only a version with its own certificate', async () => {
  const { findUpdate, downloadUpdate } = await open()
  publish('v27.1.1')
  expect(await findUpdate()).toEqual({ version: '27.1.1', byItself: true })
  publish('v27.1.1', { certificate: 'b'.repeat(40) })
  expect(await findUpdate()).toEqual({ version: '27.1.1', byItself: false })
  publish('v27.1.1', { files: ['Needle-mac.dmg'] })
  expect(await findUpdate()).toEqual({ version: '27.1.1', byItself: false })
  // Installed by somebody else.
  publish('v27.1.1')
  world.access.mockImplementation(async (path: string) => {
    if (path === '/Applications') throw new Error('EACCES')
  })
  expect(await findUpdate()).toEqual({ version: '27.1.1', byItself: false })
  world.access.mockResolvedValue(undefined)
  // Built on this Mac, without a certificate.
  world.codesign.mockReturnValue('designated => cdhash H"5649bf7a8d9950429983d3e127610e35627723c1"\n')
  publish('v27.1.1')
  expect(await findUpdate()).toEqual({ version: '27.1.1', byItself: false })
  expect(await downloadUpdate()).toBe(false)
  expect(squirrel.checkForUpdates).not.toHaveBeenCalled()
})

it('downloads a version once, and again only after the internet was gone', async () => {
  const { findUpdate, downloadUpdate } = await open()
  publish('v27.1.1')
  await findUpdate()
  const first = downloadUpdate()
  await vi.waitFor(() => expect(squirrel.checkForUpdates).toHaveBeenCalledOnce())
  expect(squirrel.setFeedURL).toHaveBeenCalledWith({
    url: 'https://github.com/GodHermit/needle-vinyl-player/releases/download/v27.1.1/Needle-mac.json',
    serverType: 'json',
  })
  world.updater.emit('error', Object.assign(new Error('offline'), { domain: 'NSURLErrorDomain' }))
  await expect(first).rejects.toThrow('offline')

  const second = downloadUpdate()
  await vi.waitFor(() => expect(squirrel.checkForUpdates).toHaveBeenCalledTimes(2))
  world.updater.emit('update-downloaded')
  expect(await second).toBe(true)
  expect(await downloadUpdate()).toBe(true)
  expect(squirrel.checkForUpdates).toHaveBeenCalledTimes(2)
})

it('gives up on a version that macOS refuses', async () => {
  const { findUpdate, downloadUpdate } = await open()
  publish('v27.1.1')
  await findUpdate()
  const refused = downloadUpdate()
  await vi.waitFor(() => expect(squirrel.checkForUpdates).toHaveBeenCalledOnce())
  world.updater.emit('error', Object.assign(new Error('did not pass validation'), { domain: 'SQRLCodeSignatureErrorDomain' }))
  expect(await refused).toBe(false)
  expect(await downloadUpdate()).toBe(false)
  expect(squirrel.checkForUpdates).toHaveBeenCalledOnce()
})

it('tries a broken download again when asked', async () => {
  const { findUpdate, downloadUpdate } = await open()
  publish('v27.1.1')
  await findUpdate()
  const broken = downloadUpdate()
  await vi.waitFor(() => expect(squirrel.checkForUpdates).toHaveBeenCalledOnce())
  world.updater.emit('error', Object.assign(new Error('the disk is full'), { domain: 'NSCocoaErrorDomain' }))
  expect(await broken).toBe(false)
  const again = downloadUpdate()
  await vi.waitFor(() => expect(squirrel.checkForUpdates).toHaveBeenCalledTimes(2))
  world.updater.emit('update-downloaded')
  expect(await again).toBe(true)
})
