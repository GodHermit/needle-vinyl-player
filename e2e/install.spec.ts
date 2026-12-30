/// <reference lib="dom" />
import { expect, test } from '@playwright/test'

interface ManifestImage {
  src: string
  sizes: string
  type: string
  form_factor?: 'wide' | 'narrow'
}

test('gives Chrome everything for the large install window', async ({ page }) => {
  await page.goto('./')
  const chrome = await page.context().newCDPSession(page)
  const { url, errors, data } = await chrome.send('Page.getAppManifest')
  expect(errors).toEqual([])
  const { icons, screenshots } = JSON.parse(data!) as Record<'icons' | 'screenshots', ManifestImage[]>

  // Chrome ignores a picture that is missing or has another size than the manifest says.
  const sizes = await page.evaluate(
    (urls) =>
      Promise.all(
        urls.map(async (src) => {
          const image = new Image()
          image.src = src
          await image.decode()
          return `${image.naturalWidth}x${image.naturalHeight}`
        }),
      ),
    [...icons, ...screenshots].map(({ src }) => new URL(src, url).href),
  )
  expect(sizes).toEqual([...icons, ...screenshots].map((image) => image.sizes))

  // Its rules for screenshots: 320 to 3840 pixels, not longer than 2.3 times the other side, one shape for each kind.
  for (const kind of ['wide', 'narrow'] as const) {
    const shapes = screenshots
      .filter(({ form_factor }) => form_factor === kind)
      .map((image) => image.sizes.split('x').map(Number))
    expect(shapes.length).toBeGreaterThan(0)
    for (const [width, height] of shapes) {
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(320)
      expect(Math.max(width, height)).toBeLessThanOrEqual(3840)
      expect(Math.max(width, height) / Math.min(width, height)).toBeLessThanOrEqual(2.3)
      expect(width / height).toBe(shapes[0][0] / shapes[0][1])
    }
  }
})
