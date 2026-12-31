import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAC_APP, REPOSITORY } from '../links'
import { PageActions } from './page-actions'

function pretend(platform: string, { fingers = 0, turns = false } = {}) {
  vi.stubGlobal('navigator', Object.create(navigator, { platform: { value: platform }, maxTouchPoints: { value: fingers } }))
  // Only phones and tablets know how they are held.
  if (turns) vi.stubGlobal('orientation', 0)
}

/** What was downloaded, and where the page would have gone. */
let opened: { href: string; target: string }[] = []

beforeEach(() => {
  opened = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    opened.push({ href: this.href, target: this.target })
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('PageActions', () => {
  it('links to the code, and leaves the page open', () => {
    render(<PageActions />)
    const link = screen.getByRole('link', { name: 'Needle on GitHub' })
    expect(link).toHaveAttribute('href', REPOSITORY)
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('downloads the Mac app once and explains how to open it', async () => {
    pretend('MacIntel')
    render(<PageActions />)
    expect(opened).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'Mac app' }))
    // Never in this tab: the music would stop if GitHub answered with a page.
    expect(opened).toEqual([{ href: MAC_APP, target: '_blank' }])
    const dialog = screen.getByRole('dialog', { name: 'Needle for Mac' })
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(4)
    expect(within(dialog).getByText(/Open Anyway/)).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'download it here' })).toHaveAttribute('href', MAC_APP)

    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opened).toHaveLength(1)
  })

  it('offers the Mac app on a MacBook with a touch screen', () => {
    pretend('MacIntel', { fingers: 10 })
    render(<PageActions />)
    expect(screen.getByRole('button', { name: 'Mac app' })).toBeInTheDocument()
  })

  it.each([
    ['Windows', 'Win32', {}],
    ['an iPad', 'MacIntel', { fingers: 5, turns: true }],
  ])('does not offer the Mac app on %s', (_name, platform, device) => {
    pretend(platform, device)
    render(<PageActions />)
    expect(screen.queryByRole('button', { name: 'Mac app' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument()
  })
})
