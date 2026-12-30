import { expect } from '@playwright/test'
import type { ElectronApplication } from '@playwright/test'
import { play, test } from './start.ts'

/** The process that makes the sound. */
const engineProcess = (app: ElectronApplication) =>
  app.evaluate(({ app }) => app.getAppMetrics().find(({ name }) => name === 'Needle Audio')?.pid)

test('changes the output while it plays, and never plays through another one', async ({ needle: { page, simulate } }) => {
  await play(page)
  await page.getByRole('button', { name: 'Show details' }).click()
  await expect(page.getByText('48000 Hz')).toHaveCount(3)

  await page.getByRole('radio', { name: /AirPods Pro/ }).click()
  await expect(page.getByText('44100 Hz')).toBeVisible()
  await expect(page.getByText('Playing.')).toBeVisible()

  // The headphones are switched off.
  simulate({ missing: ['airpods'] })
  await expect(page.getByText('Playing.')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/output-gone.png' })
})

test('follows the default output of the system', async ({ needle: { page, simulate } }) => {
  await play(page)
  await page.getByRole('button', { name: 'Show details' }).click()
  simulate({ defaultOutput: 'airpods' })
  await expect(page.getByText('44100 Hz')).toBeVisible()
  await expect(page.getByText('Playing.')).toBeVisible()
})

test('waits for a turntable that was pulled out, and goes on by itself', async ({ needle: { page, simulate } }) => {
  await play(page)
  simulate({ missing: ['turntable'] })
  await expect(page.getByText('Playing.')).toBeHidden()
  simulate({})
  await expect(page.getByText('Playing.')).toBeVisible({ timeout: 10_000 })
})

test('says so when the audio process ends, and Play starts it again', async ({ needle: { app, page } }) => {
  await play(page)
  const first = await engineProcess(app)
  expect(first).toBeGreaterThan(0)
  process.kill(first!, 'SIGKILL')
  await expect(page.getByText('Playing.')).toBeHidden()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText('Playing.')).toBeVisible()
  expect(await engineProcess(app)).not.toBe(first)
})

test('obeys the media keys, with the window closed too', async ({ needle: { app, page } }) => {
  await play(page)
  const press = (key: string) =>
    app.evaluate(({ BrowserWindow }, key) => BrowserWindow.getAllWindows()[0].webContents.send('media-key', key), key)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await press('toggle')
  await expect(page.getByText('Playing.')).toBeHidden()
  await press('toggle')
  await expect(page.getByText('Playing.')).toBeVisible()
  await press('stop')
  await expect(page.getByText('Playing.')).toBeHidden()
})

test('plays again after the page was loaded again', async ({ needle: { app, page } }) => {
  await play(page)
  const pid = await engineProcess(app)
  await page.reload()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText('Playing.')).toBeVisible()
  expect(await engineProcess(app)).toBe(pid)
})

test('loads the page again after it crashed, and lets the Mac sleep', async ({ needle: { app, page } }) => {
  await play(page)
  const awake = () => app.evaluate(({ powerSaveBlocker }) => [0, 1, 2].some((id) => powerSaveBlocker.isStarted(id)))
  expect(await awake()).toBe(true)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer())
  await expect.poll(awake).toBe(false)
  const text = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('document.body.innerText').catch(() => ''),
    )
  await expect.poll(text, { timeout: 15_000 }).toContain('press Play')
})
