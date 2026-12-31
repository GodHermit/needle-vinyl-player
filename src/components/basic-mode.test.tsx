import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { player } from '../state'
import { BasicMode } from './basic-mode'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each([
  ['a Mac', 'MacIntel', false, 'For the cleanest sound, open Needle in Chrome on a computer, or use the Mac app.'],
  ['Windows', 'Win32', false, 'For the cleanest sound, open Needle in Chrome on a computer.'],
  ['an iPad', 'MacIntel', true, 'For the cleanest sound, open Needle in Chrome on a computer.'],
])('says where Needle sounds best on %s', async (_name, platform, turns, advice) => {
  vi.stubGlobal('navigator', Object.create(navigator, { platform: { value: platform } }))
  if (turns) vi.stubGlobal('orientation', 0)
  vi.spyOn(player, 'canSetBuffer', 'get').mockReturnValue(false)
  render(<BasicMode />)
  await userEvent.click(screen.getByRole('button', { name: 'About Basic mode' }))
  expect(screen.getByText(advice)).toBeInTheDocument()
})
