import { expect, test } from '@playwright/test'

test('plays the input, shows its levels and stops', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))

  await page.goto('./')
  const status = page.getByRole('status')
  const allow = page.getByRole('button', { name: 'Allow audio input' })
  await expect(allow.or(page.getByRole('button', { name: 'Play' }))).toBeVisible()
  if (await allow.isVisible()) await allow.click()

  // Chrome's fake inputs are not turntables, so none may be preselected.
  await expect(status).toHaveText('no-turntable')
  await expect(page.getByRole('button', { name: 'Play' })).toBeDisabled()
  await page.getByRole('combobox', { name: 'Turntable:' }).click()
  await page.getByRole('option').first().click()

  await page.getByRole('button', { name: 'Play' }).click()
  await expect(status).toHaveText('playing')
  const figure = (name: string) => page.locator(`[data-figure="${name}"]`)
  await expect(figure('level')).toHaveText(/^-6\.\d dB \/ -12\.\d dB$/)
  await expect(figure('time')).toHaveText('00:05')

  // A longer buffer, chosen while playing.
  await page.getByRole('combobox', { name: 'Buffer:' }).click()
  await page.getByRole('option', { name: 'Long' }).click()
  await expect(figure('fill')).toHaveText(/^1[45]\d\d ms$/)
  await expect(status).toHaveText('playing')
  for (const name of ['underruns', 'overflows', 'lost', 'outputDropouts']) await expect(figure(name)).toHaveText('0')

  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(status).toHaveText('ready')
  expect(problems).toEqual([])
})
