import { expect, test } from '@playwright/test'

test('plays the input, shows its levels and stops', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))

  await page.goto('./')
  const allow = page.getByRole('button', { name: 'Allow audio input' })
  await expect(allow.or(page.getByRole('button', { name: 'Play' }))).toBeVisible()
  if (await allow.isVisible()) await allow.click()

  // Chrome's fake inputs are not turntables, so none may be preselected.
  await expect(page.getByText(/^No turntable found/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play' })).toBeDisabled()
  await page.getByRole('combobox', { name: 'Turntable:' }).click()
  await page.getByRole('option').first().click()

  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByText('Playing.')).toBeVisible()
  await expect(page.getByRole('meter', { name: 'Left level' })).toHaveAttribute('aria-valuetext', '-6 dB')
  await expect(page.getByRole('meter', { name: 'Right level' })).toHaveAttribute('aria-valuetext', '-12 dB')
  await expect(page.getByRole('timer', { name: '0 minutes 5 seconds' })).toBeVisible({ timeout: 10_000 })

  // A longer buffer, chosen while playing.
  await page.getByRole('radio', { name: 'Long' }).click()
  await expect(page.locator('[data-buffer-fill]')).toHaveText(/^1[45]\d0 ms$/, { timeout: 10_000 })
  await expect(page.getByText('Playing.')).toBeVisible()
  for (const name of ['underruns', 'overflows', 'lost', 'outputDropouts']) {
    await expect(page.locator(`[data-fault="${name}"]`)).toHaveText('0')
  }

  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByText(/^Ready/)).toBeVisible()
  expect(problems).toEqual([])
})
