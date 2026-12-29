/// <reference lib="dom" />
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'
import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'
import { start } from './start.ts'

const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.flac': 'audio/flac',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
}

interface Site {
  url: string
  publishUpdate(): void
  close(): Promise<void>
}

/** Serves the build like GitHub Pages does, but can publish a new version and disappear. */
const test = base.extend<{ site: Site }>({
  // Playwright insists on the braces.
  // oxlint-disable-next-line no-empty-pattern
  site: async ({}, provide) => {
    let version = 1
    const server = createServer(async (request, response) => {
      const path = new URL(request.url!, 'http://localhost').pathname.replace(/^\/needle-vinyl-player\//, '') || 'index.html'
      try {
        const file = await readFile(new URL(`../dist/${path}`, import.meta.url))
        response.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream')
        // Browsers compare this file byte by byte to find out whether there is a new version.
        response.end(path === 'sw.js' ? `${file}\n// ${version}` : file)
      } catch {
        response.writeHead(404).end()
      }
    })
    await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
    const close = () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      })
    await provide({
      url: `http://localhost:${(server.address() as AddressInfo).port}/needle-vinyl-player/`,
      publishUpdate: () => (version += 1),
      close,
    })
    if (server.listening) await close()
  },
})

const stored = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.controller !== null)

test('opens and plays without the internet after one visit', async ({ page, site }) => {
  await page.goto(site.url)
  await stored(page)
  await site.close()
  await expect(fetch(site.url)).rejects.toThrow()

  // The silent sound behind the play/pause key must go on too, beyond its end.
  await page.addInitScript(() => {
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () {
      Object.assign(window, { silence: this })
      return play.call(this)
    }
  })
  await start(page, site.url)
  const silence = () =>
    page.evaluate(() => {
      const { currentTime, duration, paused, error } = (window as unknown as { silence: HTMLMediaElement }).silence
      return { currentTime, duration, paused, error: error?.message }
    })
  await expect.poll(async () => (await silence()).currentTime).toBeGreaterThan(0)
  await page.evaluate(() => {
    const { silence } = window as unknown as { silence: HTMLMediaElement }
    silence.currentTime = silence.duration - 0.5
  })
  await expect.poll(async () => (await silence()).currentTime).toBeLessThan(5)
  expect(await silence()).toMatchObject({ paused: false, error: undefined })
  await expect(page.getByText('Playing.')).toBeVisible()
  // Of its parts for the different alphabets, only the ones on the page are loaded.
  expect(await page.evaluate(() => [...document.fonts].map((font) => font.status))).toContain('loaded')
})

test('offers an update only while stopped, and never reloads while playing', async ({ page, context, site }) => {
  // A page that is loaded again loses its mark.
  const mark = (page: Page) => page.evaluate(() => void Object.assign(window, { marked: true }))
  const marked = (page: Page) => page.evaluate(() => 'marked' in window)
  const offer = (page: Page) => page.getByRole('button', { name: 'Update', exact: true })

  await start(page, site.url)
  await stored(page)
  const other = await context.newPage()
  await other.goto(site.url)
  await Promise.all([mark(page), mark(other)])
  await expect(offer(other)).toHaveCount(0)

  site.publishUpdate()
  await other.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()))
  await expect(offer(other)).toBeVisible()
  await expect(offer(page)).toHaveCount(0)

  // Taken in one window, it reaches the window that plays only when the music stops.
  await offer(other).click()
  await expect.poll(() => marked(other).catch(() => true)).toBe(false)
  await expect(offer(other)).toHaveCount(0)
  await page.waitForTimeout(1000)
  expect(await marked(page)).toBe(true)
  await expect(page.getByText('Playing.')).toBeVisible()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect.poll(() => marked(page).catch(() => true)).toBe(false)
  await expect(page.getByRole('heading', { name: 'Needle' })).toBeVisible()
  await expect(offer(page)).toHaveCount(0)
})
