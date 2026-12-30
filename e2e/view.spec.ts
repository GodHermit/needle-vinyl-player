/// <reference lib="dom" />
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const BLACK = '#141517'

/** Page, title bar, and the first dot of the resting equalizer, which is drawn on a canvas. */
const colours = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector('canvas')!
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    const solid = data.findIndex((value, i) => i % 4 === 3 && value === 255)
    return {
      page: getComputedStyle(document.documentElement).getPropertyValue('--bg'),
      titleBar: document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content,
      dot: [...data.slice(solid - 3, solid)],
    }
  })

const LIGHT = { page: '#fff', titleBar: '#fff', dot: [0xce, 0xd4, 0xda] }
const DARK = { page: BLACK, titleBar: BLACK, dot: [0x3b, 0x40, 0x46] }

test('follows the system, and keeps a chosen theme and hidden instructions', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('./')
  await expect.poll(() => colours(page)).toEqual(DARK)
  // Otherwise a dark page starts with a white flash.
  expect(await page.locator('script[type=module]').getAttribute('blocking')).toBe('render')

  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(() => colours(page)).toEqual(LIGHT)

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('radio', { name: 'Dark' }).click()
  await page.getByRole('switch', { name: 'Show instructions' }).click()
  await expect(page.getByText('1. Plug in')).toBeHidden()
  await expect.poll(() => colours(page)).toEqual(DARK)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Needle' })).toBeVisible()
  await expect(page.getByText('1. Plug in')).toBeHidden()
  await expect.poll(() => colours(page)).toEqual(DARK)
})

test('downloads the Mac app and shows how to open it, while the page stays', async ({ page, context }) => {
  // Not from GitHub, but answered the way GitHub does.
  let asked = 0
  await context.route('https://github.com/**/Needle-mac.dmg', (route) => {
    asked++
    return route.fulfill({
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename=Needle-mac.dmg' },
      body: 'dmg',
    })
  })
  await page.goto('./')
  const button = page.getByRole('button', { name: 'Mac app' })
  await button.click()
  const dialog = page.getByRole('dialog', { name: 'Needle for Mac' })
  await expect(dialog.getByText('Open Anyway')).toBeVisible()
  await expect.poll(() => asked).toBe(1)
  await page.screenshot({ path: 'test-results/mac-app.png' })
  // Space belongs to the window, and Escape closes it.
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(button).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Needle' })).toBeVisible()
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 375, height: 667 })
  await page.screenshot({ path: 'test-results/mac-app-phone-header.png' })
  await button.click()
  await expect(dialog).toBeVisible()
  await page.screenshot({ path: 'test-results/mac-app-phone.png' })
})
