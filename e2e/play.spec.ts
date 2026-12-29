/// <reference lib="dom" />
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/** Allows the input, chooses it and presses Play. */
async function start(page: Page) {
  await page.goto('./')
  const allow = page.getByRole('button', { name: 'Allow audio input' })
  await expect(allow.or(page.getByRole('button', { name: 'Play', exact: true }))).toBeVisible()
  // It goes away by itself when Chrome has already granted access.
  if (await allow.isVisible()) await allow.click({ timeout: 2000 }).catch(() => {})

  // Chrome's fake inputs are not turntables, so none may be preselected.
  await expect(page.getByText(/^No turntable found/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled()
  await page.getByRole('combobox', { name: 'Turntable:' }).click()
  await page.getByRole('option').first().click()

  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText('Playing.')).toBeVisible()
}

async function chooseSound(page: Page, name: string) {
  const sound = page.getByRole('combobox', { name: 'Sound:' })
  await sound.click()
  await page.getByRole('option', { name }).click()
  await expect(sound).toHaveText(name)
}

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

  await start(page)

  // The data is hidden until asked for.
  const figure = (name: string) => page.locator(`[data-figure="${name}"]`)
  await expect(figure('level')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show details' }).click()
  await expect(figure('level')).toHaveText(/^-6\.\d dB \/ -12\.\d dB$/)
  await expect(figure('time')).toHaveText('00:05', { timeout: 10_000 })

  // Another output and another sound, and a longer buffer, all while playing.
  const output = page.getByRole('radiogroup', { name: 'Play through:' }).getByRole('radio').last()
  await output.click()
  await expect(output).toBeChecked()
  await chooseSound(page, 'More bass')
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

test('changes the sound with a preset, and leaves every sample alone when flat', async ({ page }) => {
  // Watches the sound as it leaves the audio thread and as it reaches the output.
  await page.addInitScript(() => {
    type Connect = (this: AudioNode, to: AudioNode, ...channels: number[]) => AudioNode
    const connect = AudioNode.prototype.connect as Connect
    const watch = (node: AudioNode) => {
      const analyser = new AnalyserNode(node.context, { fftSize: 32768 })
      connect.call(node, analyser)
      return analyser
    }
    let before: AnalyserNode | null = null
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode, ...channels: number[]) {
      if (this instanceof AudioWorkletNode) before ??= watch(this)
      if (to instanceof AudioDestinationNode) {
        const after = watch(this)
        const context = this.context as AudioContext
        const compare = async () => {
          // Both must have heard the same moment.
          await context.suspend()
          const [a, b] = [before!, after].map((analyser) => {
            const samples = new Float32Array(analyser.fftSize)
            analyser.getFloatTimeDomainData(samples)
            return samples
          })
          await context.resume()
          return { sound: a.some((sample) => sample !== 0), same: a.every((sample, i) => sample === b[i]) }
        }
        Object.assign(window, { compare })
      }
      return connect.call(this, to, ...channels)
    } as typeof AudioNode.prototype.connect
  })
  const compare = () => page.evaluate(() => (window as unknown as { compare: () => Promise<object> }).compare())

  await start(page)
  await expect.poll(compare).toEqual({ sound: true, same: true })
  await chooseSound(page, 'More bass')
  await expect.poll(compare).toEqual({ sound: true, same: false })
  await chooseSound(page, 'Flat')
  await expect.poll(compare).toEqual({ sound: true, same: true })
})

test('draws the sound as a line that follows its handles', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name: 'Adjust' }).click()
  const handle = page.getByRole('slider', { name: '55 Hz' })
  const { x, y, width, height } = (await handle.boundingBox())!
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width / 2, y + height / 2 - 30, { steps: 5 })

  // Up is louder, and the line does not lag behind.
  await expect(handle).toHaveAttribute('aria-valuetext', /^\+[4-7] dB$/)
  const distances = await page.evaluate(() => {
    const line = document.querySelector<SVGPathElement>('[role=group] path:last-of-type')!
    const toScreen = line.getScreenCTM()!
    const length = line.getTotalLength()
    const points = Array.from({ length: 2000 }, (_, i) =>
      line.getPointAtLength((length * i) / 1999).matrixTransform(toScreen),
    )
    return [...document.querySelectorAll('[role=group] [role=slider]')].map((element) => {
      const box = element.getBoundingClientRect()
      const [centreX, centreY] = [box.x + box.width / 2, box.y + box.height / 2]
      return Math.min(...points.map((point) => Math.hypot(point.x - centreX, point.y - centreY)))
    })
  })
  expect(distances).toHaveLength(10)
  expect(Math.max(...distances)).toBeLessThan(1)
  await page.mouse.up()

  await expect(page.getByRole('combobox', { name: 'Sound:' })).toHaveText('Custom')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(handle).toHaveAttribute('aria-valuetext', '0 dB')
})
