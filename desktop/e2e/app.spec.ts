/// <reference lib="dom" />
import { expect } from '@playwright/test'
import { play, test } from './start.ts'

for (const engine of ['simulated', 'browser'] as const) {
  test.describe(`the ${engine} engine`, () => {
    test.use({ engine })

    test('plays the turntable, and goes on when the window is closed', async ({ needle: { app, page } }) => {
      const problems: string[] = []
      page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
      page.on('pageerror', (error) => problems.push(error.message))

      await play(page)
      await page.getByRole('button', { name: 'Show details' }).click()
      await expect(page.getByText('Backup engine')).toBeVisible({ visible: engine === 'browser' })
      const figure = (name: string) => page.locator(`[data-figure="${name}"]`)
      await expect(figure('level')).toHaveText(/^-6\.\d dB \/ -12\.\d dB$/)

      const visible = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()))
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
      expect(await visible()).toEqual([false])
      // Longer than the silent sound behind the media keys, which has to start over.
      await expect(figure('time')).toHaveText('00:12', { timeout: 20_000 })
      await app.evaluate(({ app }) => app.emit('activate'))
      expect(await visible()).toEqual([true])

      for (const name of ['underruns', 'overflows', 'lost']) await expect(figure(name)).toHaveText('0')
      await page.getByRole('button', { name: 'Stop' }).click()
      await expect(page.getByText(/^Ready/)).toBeVisible()
      expect(problems).toEqual([])
    })
  })
}

test.describe('the browser engine', () => {
  test.use({ engine: 'browser' })
  test('may use every output', async ({ needle: { page } }) => {
    const chosen = await page.evaluate(async () => {
      const outputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput')
      // Nothing plays here; it is only about being allowed to.
      return Promise.all(outputs.map(({ deviceId }) => new Audio().setSinkId(deviceId).then(() => 'allowed', String)))
    })
    expect(chosen.length).toBeGreaterThan(0)
    expect(new Set(chosen)).toEqual(new Set(['allowed']))
  })
})

test('gives the page nothing but what it needs', async ({ needle: { app, page } }) => {
  const seen = await page.evaluate(async () => ({
    bridge: Object.keys(window.needle!).sort(),
    node: ['require', 'process', 'module'].filter((name) => name in window),
    outside: (await fetch('/..%2fmain.cjs').catch(() => null))?.status,
    camera: await navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'allowed', (e: Error) => e.name),
    workers: (await navigator.serviceWorker?.getRegistrations().catch(() => []))?.length ?? 0,
  }))
  expect(seen).toEqual({
    bridge: [
      'askForMicrophone',
      'connectEngine',
      'downloadUpdate',
      'findUpdate',
      'installUpdate',
      'microphone',
      'native',
      'onMediaKey',
      'setPlaying',
      'setTheme',
    ],
    node: [],
    outside: 404,
    camera: 'NotAllowedError',
    workers: 0,
  })

  const left = app.evaluate(
    ({ webContents }) =>
      new Promise<string>((resolve) => {
        webContents.getAllWebContents()[0].once('did-navigate', (_event, url) => resolve(url))
        setTimeout(() => resolve('stayed'), 1500)
      }),
  )
  // A file of the app itself, which would load even without the internet.
  await page.evaluate(() => void (location.href = '/index.html'))
  expect(await left).toBe('stayed')
  expect(page.url()).toBe('app://needle/')
  await page.evaluate(() => void window.open('app://needle/other'))
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
})

test('tells about a new version, only while no record plays', async ({ needle: { app, page } }) => {
  const publish = (version: string) =>
    app.evaluate(({ ipcMain }, found) => {
      ipcMain.removeHandler('find-update')
      ipcMain.handle('find-update', () => found)
    }, { version, byItself: false })
  await app.evaluate(({ app, shell }) => {
    shell.openExternal = async (url) => void app.emit('opened', url)
  })
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  const notice = page.getByText('Needle 99.1.1 is available', { exact: true })

  await settings.click()
  await page.getByRole('button', { name: 'Check now' }).click()
  await expect(page.getByText('There is no new version to download.')).toBeVisible()
  await page.screenshot({ path: 'test-results/check.png' })
  await publish('99.1.1')
  await page.getByRole('button', { name: 'Check now' }).click()
  await expect(page.getByText('Needle 99.1.1 is available.')).toBeVisible()
  await page.screenshot({ path: 'test-results/found.png' })
  await page.keyboard.press('Escape')
  await expect(notice).toBeVisible()
  await page.screenshot({ path: 'test-results/notice.png' })

  await play(page)
  await expect(notice).toBeHidden()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(notice).toBeVisible()

  // From the settings, which close for it.
  await settings.click()
  const opened = app.evaluate(({ app }) => new Promise((resolve) => app.once('opened' as 'activate', resolve)))
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Download' }).click()
  expect(await opened).toBe('https://github.com/GodHermit/needle-vinyl-player/releases/latest/download/Needle-mac.dmg')
  const steps = page.getByRole('dialog', { name: 'Install Needle 99.1.1' })
  await expect(steps.getByText(/^Quit Needle/)).toBeVisible()
  await page.screenshot({ path: 'test-results/install.png' })
  await steps.getByRole('button', { name: 'Close' }).click()
  await expect(steps).toBeHidden()
  await expect(settings).toBeFocused()
  await expect(notice).toBeHidden()

  // One that it can install by itself.
  await app.evaluate(({ app, ipcMain }) => {
    ipcMain.removeHandler('find-update')
    ipcMain.handle('find-update', () => ({ version: '99.1.2', byItself: true }))
    ipcMain.removeHandler('download-update')
    ipcMain.handle('download-update', () => true)
    ipcMain.removeAllListeners('install-update')
    ipcMain.on('install-update', () => app.emit('installed'))
  })
  await settings.click()
  await page.getByRole('button', { name: 'Check now' }).click()
  await expect(page.getByText('Needle 99.1.2 is ready', { exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/ready.png' })
  const installed = app.evaluate(({ app }) => new Promise<void>((resolve) => app.once('installed' as 'activate', () => resolve())))
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Restart' }).click()
  await installed
  expect(page.url()).toBe('app://needle/')
})

test('has a title bar in the colour of the page, and follows its theme', async ({ needle: { app, page } }) => {
  // It is this app.
  await expect(page.getByRole('link', { name: 'Needle on GitHub' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mac app' })).toBeHidden()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.keyboard.press('Escape')
  await page.screenshot({ path: 'test-results/dark.png' })
})
