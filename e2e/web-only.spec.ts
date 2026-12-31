import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Playwright has just built it.
const assets = new URL('../dist/assets/', import.meta.url)

test('the web version has no code of the Mac app', () => {
  const scripts = readdirSync(assets).filter((name) => name.endsWith('.js'))
  expect(scripts.length).toBeGreaterThan(0)
  const code = scripts.map((name) => readFileSync(new URL(name, assets), 'utf8')).join()
  // Something that must be there, or the search below would prove nothing.
  expect(code).toContain('Basic mode')
  for (const text of ['needle-engine', 'connectEngine', 'askForMicrophone', 'Backup engine', 'Core Audio', 'needle-output', 'Exclusive', 'findUpdate', 'installUpdate', 'Check now', 'needle-updates', 'Choose Replace']) {
    expect(code.includes(text), text).toBe(false)
  }
})
