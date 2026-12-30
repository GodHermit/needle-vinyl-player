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
