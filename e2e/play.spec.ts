/// <reference lib="dom" />
import { expect, test } from '@playwright/test'

test('plays the input, shows its levels and stops', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))

  // The handlers Chrome calls for the play/pause key; the key itself cannot be pressed from here.
  await page.addInitScript(() => {
    const keys: Record<string, () => void> = {}
    const media: HTMLMediaElement[] = []
    Object.assign(window, { keys, media })
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () {
      if (!media.includes(this)) media.push(this)
      return play.call(this)
    }
    const { mediaSession } = navigator
    const original = mediaSession.setActionHandler.bind(mediaSession)
    mediaSession.setActionHandler = (action, handler) => {
      if (handler) keys[action] = () => handler({ action })
      original(action, handler)
    }
  })
  const press = (key: 'play' | 'pause') =>
    page.evaluate((name) => (window as unknown as { keys: Record<string, () => void> }).keys[name](), key)

  // Chrome sends the keys only to a page that has a media element, and learns from it what to call.
  const silentSound = () =>
    page.evaluate(() =>
      (window as unknown as { media: HTMLMediaElement[] }).media.map(({ paused, currentTime }) => ({
        paused,
        started: currentTime > 0,
      })),
    )

  await page.goto('./')
  const allow = page.getByRole('button', { name: 'Allow audio input' })
  await expect(allow.or(page.getByRole('button', { name: 'Play', exact: true }))).toBeVisible()
  if (await allow.isVisible()) await allow.click()

  // Chrome's fake inputs are not turntables, so none may be preselected.
  await expect(page.getByText(/^No turntable found/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled()
  await page.getByRole('combobox', { name: 'Turntable:' }).click()
  await page.getByRole('option').first().click()

  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText('Playing.')).toBeVisible()

  // The data is hidden until asked for.
  const figure = (name: string) => page.locator(`[data-figure="${name}"]`)
  await expect(figure('level')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show details' }).click()
  await expect(figure('level')).toHaveText(/^-6\.\d dB \/ -12\.\d dB$/)
  await expect(figure('time')).toHaveText('00:05', { timeout: 10_000 })

  // Another output with one click, and a longer buffer, both while playing.
  await page.getByRole('radio').last().click()
  await expect(page.getByRole('radio').last()).toBeChecked()
  await page.getByRole('combobox', { name: 'Buffer:' }).click()
  await page.getByRole('option', { name: 'Long' }).click()
  await expect(figure('fill')).toHaveText(/^1[45]\d\d ms$/, { timeout: 10_000 })
  await expect(page.getByText('Playing.')).toBeVisible()
  for (const name of ['underruns', 'overflows', 'lost', 'outputDropouts']) await expect(figure(name)).toHaveText('0')

  expect(await silentSound()).toEqual([{ paused: false, started: true }])
  await press('pause')
  await expect(page.getByText(/^Ready/)).toBeVisible()
  expect(await silentSound()).toEqual([{ paused: true, started: true }])
  await press('play')
  await expect(page.getByText('Playing.')).toBeVisible()

  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByText(/^Ready/)).toBeVisible()
  expect(problems).toEqual([])
})
