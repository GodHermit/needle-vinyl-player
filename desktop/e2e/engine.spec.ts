import { expect } from '@playwright/test'
import type { ElectronApplication } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { play, test } from './start.ts'

/** The steps of the sound under "Show details". */
const path = (page: Page) => page.getByRole('listitem').filter({ hasText: /^(Turntable|Needle|Output)/ })

const way = (page: Page, name: string) => page.getByRole('radiogroup', { name: 'Play it as:' }).getByRole('radio', { name })

/** The process that makes the sound. */
const engineProcess = (app: ElectronApplication) =>
  app.evaluate(({ app }) => app.getAppMetrics().find(({ name }) => name === 'Needle Audio')?.pid)

test('changes the output while it plays, and never plays through another one', async ({ needle: { page, simulate } }) => {
  await play(page)
  await page.getByRole('button', { name: 'Show details' }).click()
  await expect(path(page)).toHaveText([/48 kHz$/, /Changes nothing48 kHz$/, /MacBook Pro Speakers48 kHz$/])
  await expect(page.getByText('Every sample reaches the output unchanged.')).toBeVisible()

  await page.getByRole('radio', { name: /AirPods Pro/ }).click()
  await expect(path(page).last()).toHaveText(/AirPods Pro44.1 kHz, converted$/)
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
  await expect(path(page).last()).toHaveText(/AirPods Pro44.1 kHz, converted$/)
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

test('plays in the chosen way, and remembers it', async ({ needle: { page, simulate } }) => {
  await play(page)
  await page.getByRole('button', { name: 'Show details' }).click()
  await expect(way(page, 'Direct')).toBeChecked()
  await expect(way(page, 'Exclusive')).toBeDisabled()

  await way(page, 'Spatial Audio').click()
  await expect(path(page).last()).toContainText('MacBook Pro Speakers, Spatial Audio')
  await expect(page.getByText('macOS changes the sound for Spatial Audio.')).toBeVisible()
  const sides = page.getByRole('switch', { name: 'Left and right from the sides' })
  await expect(sides).toBeChecked()
  await page.screenshot({ path: 'test-results/spatial.png' })
  await sides.click()
  await expect(page.getByText('two speakers stood in front of you')).toBeVisible()
  await expect(path(page).last()).toContainText('Spatial Audio')

  await page.getByRole('radio', { name: /AirPods Pro/ }).click()
  await way(page, 'Exclusive').click()
  await expect(sides).toBeHidden()
  await expect(path(page).last()).toContainText('AirPods Pro, Exclusive')
  await expect(page.getByText('Other apps are silent on AirPods Pro')).toBeVisible()
  await expect(page.getByText('Playing.')).toBeVisible()
  await page.screenshot({ path: 'test-results/exclusive.png', fullPage: true })

  await page.reload()
  await expect(way(page, 'Exclusive')).toBeChecked()

  simulate({ shared: ['speakers'] })
  await page.getByRole('radio', { name: /MacBook Pro Speakers/ }).last().click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText('cannot be used by one app alone')).toBeVisible()
  await expect(path(page).last()).toHaveText(/MacBook Pro Speakers48 kHz$/)
})

test('leaves the rate of the output as it was, even when it quits', async ({ needle: { app, page } }, info) => {
  const file = info.outputPath('user-data/outputs-to-restore.json')
  const NOTHING = '{"rates":{},"defaultOutput":null}'
  const notes = () => (existsSync(file) ? readFileSync(file, 'utf8') : '')
  await play(page)
  expect(JSON.parse(notes()).rates).toEqual({ speakers: { from: 44_100, to: 48_000 } })
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect.poll(notes).toBe(NOTHING)

  await page.getByRole('button', { name: 'Show details' }).click()
  await page.getByRole('switch', { name: 'Match the sample rate' }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(path(page).last()).toHaveText(/44.1 kHz, converted$/)
  expect(notes()).toBe(NOTHING)
  await page.getByRole('switch', { name: 'Match the sample rate' }).click()
  await expect(path(page).last()).toHaveText(/Speakers48 kHz$/)
  expect(notes()).toContain('speakers')
  await app.close()
  expect(notes()).toBe(NOTHING)
})

test('turns the output itself up and down, without a jump', async ({ needle: { page } }) => {
  const slider = page.getByRole('slider', { name: 'Volume' })
  await play(page)
  await page.getByRole('button', { name: 'Show details' }).click()
  await slider.press('Home')
  await expect(slider).toHaveAttribute('aria-valuenow', '0')
  await page.getByRole('switch', { name: 'Use the volume of the output' }).click()
  // Needle was silent, so the output is now.
  await expect(page.getByText('turns MacBook Pro Speakers itself')).toBeVisible()
  await expect(slider).toHaveAttribute('aria-valuenow', '0')
  await expect(path(page).nth(1)).toContainText('Changes nothing')
  for (let i = 0; i < 5; i++) await slider.press('ArrowRight')
  await expect(slider).not.toHaveAttribute('aria-valuenow', '0')
  const moved = await slider.getAttribute('aria-valuenow')
  // Longer than any answer of the output takes.
  await page.waitForTimeout(700)
  await expect(slider).toHaveAttribute('aria-valuenow', moved!)

  await page.getByRole('switch', { name: 'Use the volume of the output' }).click()
  await expect(slider).toHaveAttribute('aria-valuenow', '0')
  await expect(path(page).nth(1)).toContainText('Volume 0%')
})

test('does not get loud on an output without a volume of its own', async ({ needle: { page, simulate } }) => {
  simulate({ fixed: ['airpods'] })
  const slider = page.getByRole('slider', { name: 'Volume' })
  await play(page)
  await page.getByRole('button', { name: 'Show details' }).click()
  await page.getByRole('switch', { name: 'Use the volume of the output' }).click()
  await expect(slider).toHaveAttribute('aria-valuenow', '50')
  await page.getByRole('radio', { name: /AirPods Pro/ }).click()
  await expect(page.getByText('AirPods Pro has no volume of its own')).toBeVisible()
  // The volume of Needle was at 100% all the time, but nobody could see that.
  await expect(slider).toHaveAttribute('aria-valuenow', '50')
  await expect(path(page).nth(1)).toContainText('Volume 50%')
})
