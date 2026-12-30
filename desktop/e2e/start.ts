import { _electron as electron, expect, test as base } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import writeTone from '../../e2e/tone.ts'
import { TONE_FILE } from '../../playwright.config.ts'

const executablePath = createRequire(import.meta.url)('electron') as string
const APP = fileURLToPath(new URL('..', import.meta.url))

interface App {
  app: ElectronApplication
  page: Page
}

/** The Mac app with settings of its own, and a turntable that plays a 440 Hz tone. */
export const test = base.extend<{ needle: App }>({
  // oxlint-disable-next-line no-empty-pattern
  needle: async ({}, provide, info) => {
    writeTone()
    const app = await electron.launch({
      executablePath,
      args: [
        APP,
        `--user-data-dir=${info.outputPath('user-data')}`,
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${TONE_FILE}`,
        // Or the audio process may not read that file.
        '--disable-features=AudioServiceSandbox',
        '--mute-audio',
      ],
      env: { ...process.env, NEEDLE_TEST: '1' } as Record<string, string>,
    })
    await provide({ app, page: await app.firstWindow() })
    await app.close()
  },
})

/** Chooses the simulated turntable and presses Play. */
export async function play(page: Page): Promise<void> {
  await page.getByRole('combobox', { name: 'Turntable:' }).click()
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText('Playing.')).toBeVisible()
}
