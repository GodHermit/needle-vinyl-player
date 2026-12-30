/// <reference lib="dom" />
import { expect } from '@playwright/test'
import { play, test } from './start.ts'

test('plays the turntable, and goes on when the window is closed', async ({ needle: { app, page } }) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))

  await play(page)
  await page.getByRole('button', { name: 'Show details' }).click()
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

test('gives the page nothing but what it needs', async ({ needle: { app, page } }) => {
  const seen = await page.evaluate(async () => ({
    bridge: Object.keys(window.needle!).sort(),
    node: ['require', 'process', 'module'].filter((name) => name in window),
    outside: (await fetch('/../main.cjs').catch(() => null))?.status,
    camera: await navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'allowed', (e: Error) => e.name),
    workers: (await navigator.serviceWorker?.getRegistrations().catch(() => []))?.length ?? 0,
  }))
  expect(seen).toEqual({
    bridge: ['askForMicrophone', 'microphone', 'setPlaying', 'setTheme'],
    node: [],
    outside: 404,
    camera: 'NotAllowedError',
    workers: 0,
  })

  await page.evaluate(() => void (location.href = 'https://example.com/'))
  expect(page.url()).toBe('app://needle/')
  await page.evaluate(() => void window.open('app://needle/other'))
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
})

test('has a title bar in the colour of the page, and follows its theme', async ({ needle: { app, page } }) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.keyboard.press('Escape')
  await page.screenshot({ path: 'test-results/dark.png' })
})
