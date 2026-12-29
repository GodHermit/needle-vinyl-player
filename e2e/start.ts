import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/** Allows the input, chooses it and presses Play. */
export async function start(page: Page, url = './') {
  await page.goto(url)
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
