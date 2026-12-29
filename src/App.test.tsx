import { act, render, screen, within } from '@testing-library/react'
import { Profiler } from 'react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { PlayerState } from './lib/audio/player'
import type { Report } from './lib/audio/types'
import { player as realPlayer, usePlayer } from './state'

vi.mock('./state', async () => {
  const { create } = await import('zustand')
  const store = create(() => ({}))
  const listeners = new Set<(report: unknown) => void>()
  return {
    usePlayer: store,
    player: {
      get state() {
        return store.getState()
      },
      canSetBuffer: true,
      canChooseOutput: true,
      requestAccess: vi.fn(),
      selectInput: vi.fn(),
      selectOutput: vi.fn(),
      setVolume: vi.fn(),
      setBuffer: vi.fn(),
      resetListened: vi.fn(),
      play: vi.fn(),
      stop: vi.fn(),
      onReport(listener: (report: unknown) => void) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      report: (report: unknown) => listeners.forEach((listener) => listener(report)),
    },
  }
})

type Fake = { -readonly [K in keyof typeof realPlayer]: (typeof realPlayer)[K] } & {
  report: (report: Report) => void
}
const player = realPlayer as unknown as Fake

const READY: PlayerState = {
  status: 'ready',
  failure: null,
  inputs: [{ id: 'usb', label: 'USB AUDIO  CODEC (08bb:29c0)', connected: true }],
  outputs: [
    { id: 'default', label: 'System default', connected: true },
    { id: 'airpods', label: 'AirPods Pro (Bluetooth)', connected: false },
  ],
  inputId: 'usb',
  outputId: 'default',
  systemOutput: 'MacBook Pro Speakers (Built-in)',
  volume: 80,
  buffer: 'normal',
  listened: 0,
  outputUnstable: false,
  info: null,
}

const PLAYING: Partial<PlayerState> = {
  status: 'playing',
  info: { mode: 'full', inputRate: 48000, contextRate: 48000, outputRate: 44100, channels: 2, warnings: [] },
}

const REPORT: Report = {
  left: 0.5,
  right: 0.25,
  buffer: {
    buffering: false,
    fillMs: 600,
    lowestMs: 500,
    highestMs: 700,
    underruns: 1,
    overflows: 2,
    recentres: 0,
  },
  lost: 3,
  outputDropouts: null,
}

const change = (state: Partial<PlayerState>) => act(() => usePlayer.setState(state))
const fault = (name: string) => document.querySelector(`[data-fault="${name}"]`)
const digits = () =>
  [...screen.getByRole('timer').querySelectorAll('[data-digit]')].map((e) => e.getAttribute('data-digit')).join('')

beforeEach(() => {
  vi.clearAllMocks()
  player.canSetBuffer = true
  player.canChooseOutput = true
  usePlayer.setState(READY)
})

describe('first visit', () => {
  it('asks for audio input instead of offering Play', async () => {
    change({ status: 'needs-permission', inputs: [], inputId: null })
    render(<App />)
    expect(screen.queryByRole('button', { name: 'Play' })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Turntable:' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Allow audio input' }))
    expect(player.requestAccess).toHaveBeenCalledOnce()
  })
})

describe('controls', () => {
  it('plays when ready and stops while playing', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(player.play).toHaveBeenCalledOnce()
    change(PLAYING)
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(player.stop).toHaveBeenCalledOnce()
  })

  it('can also stop while it waits for the turntable to come back', () => {
    change({ status: 'input-lost' })
    render(<App />)
    expect(screen.getByRole('button', { name: 'Stop' })).toBeEnabled()
  })

  it('cannot play without an input', () => {
    change({ status: 'no-turntable', inputId: null })
    render(<App />)
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
  })

  it('shows tidy device names and what the system default is', () => {
    render(<App />)
    expect(screen.getByRole('combobox', { name: 'Turntable:' })).toHaveTextContent(/^USB AUDIO CODEC$/)
    expect(screen.getByText('Now: MacBook Pro Speakers (Built-in)')).toBeInTheDocument()
  })

  it('explains why the output cannot be chosen in some browsers', () => {
    player.canChooseOutput = false
    render(<App />)
    expect(screen.getByRole('combobox', { name: 'Output:' })).toBeDisabled()
    expect(screen.getByText(/This browser cannot choose an output/)).toBeInTheDocument()
  })

  it('changes the volume from the keyboard', async () => {
    render(<App />)
    act(() => screen.getByRole('slider', { name: 'Volume' }).focus())
    await userEvent.keyboard('{ArrowLeft}')
    expect(player.setVolume).toHaveBeenCalledWith(79)
    expect(screen.getByText('80%')).toBeInTheDocument()
  })

  it('warns when the output keeps cutting out', () => {
    change({ ...PLAYING, outputUnstable: true })
    render(<App />)
    expect(screen.getByText(/keeps cutting out/)).toBeInTheDocument()
  })
})

describe('Space key', () => {
  it('toggles playing', async () => {
    render(<App />)
    await userEvent.keyboard(' ')
    expect(player.play).toHaveBeenCalledOnce()
    change(PLAYING)
    await userEvent.keyboard(' ')
    expect(player.stop).toHaveBeenCalledOnce()
  })

  it('still works after the volume was changed', async () => {
    render(<App />)
    act(() => screen.getByRole('slider', { name: 'Volume' }).focus())
    await userEvent.keyboard(' ')
    expect(player.play).toHaveBeenCalledOnce()
  })

  it('belongs to the focused control', async () => {
    render(<App />)
    act(() => screen.getByRole('button', { name: 'About Levels' }).focus())
    await userEvent.keyboard(' ')
    expect(player.play).not.toHaveBeenCalled()
  })

  it('toggles only once while held, ignores shortcuts, and never scrolls the page', () => {
    render(<App />)
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true, ...init })
      document.body.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(press({ repeat: true })).toBe(true)
    expect(press({ metaKey: true })).toBe(false)
    expect(player.play).not.toHaveBeenCalled()
    expect(press({})).toBe(true)
  })
})

describe('listening time', () => {
  it('shows minutes and seconds, also after more than 99 minutes', () => {
    change({ listened: 21 * 60 + 47 })
    render(<App />)
    expect(digits()).toBe('2147')
    expect(screen.getByRole('timer')).toHaveAccessibleName('21 minutes 47 seconds')
    change({ listened: 101 * 60 + 1 })
    expect(digits()).toBe('10101')
    expect(screen.getByRole('timer')).toHaveAccessibleName('101 minutes 1 second')
  })

  it('can be reset once there is something to reset', async () => {
    render(<App />)
    const reset = screen.getByRole('button', { name: 'Reset time' })
    await userEvent.click(reset)
    expect(reset).toHaveAttribute('aria-disabled', 'true')
    expect(player.resetListened).not.toHaveBeenCalled()
    change({ listened: 5 })
    await userEvent.click(reset)
    expect(player.resetListened).toHaveBeenCalledOnce()
  })

  it.each([
    ['ready', false],
    ['playing', true],
    ['low-signal', true],
    ['quiet', false],
  ] as const)('lamp while %s: %s', (status, lit) => {
    change({ status })
    render(<App />)
    expect(document.querySelector('.lamp')?.hasAttribute('data-lit')).toBe(lit)
  })
})

describe('levels and signal path', () => {
  it('follows the reports without rendering, and goes dark after Stop', () => {
    change(PLAYING)
    render(<App />)
    const left = screen.getByRole('meter', { name: 'Left level' })
    act(() => player.report(REPORT))
    expect(within(left).getByText('−6 dB')).toBeInTheDocument()
    expect(left.querySelector<HTMLElement>('.meter-lamp')?.style.getPropertyValue('--glow')).toBe('1')
    expect(fault('underruns')).toHaveTextContent('1')
    expect(fault('overflows')).toHaveTextContent('2')
    expect(fault('lost')).toHaveTextContent('3')
    expect(fault('outputDropouts')).toHaveTextContent('not measured')

    change({ status: 'ready', info: null })
    expect(left).toHaveAttribute('aria-valuetext', 'silent')
    expect(left.querySelector<HTMLElement>('.meter-lamp')?.style.getPropertyValue('--glow')).toBe('')
    // The counters stay readable.
    expect(fault('underruns')).toHaveTextContent('1')
  })

  it('does not render the page for level reports', () => {
    change(PLAYING)
    const onRender = vi.fn()
    render(
      <Profiler id="page" onRender={onRender}>
        <App />
      </Profiler>,
    )
    onRender.mockClear()
    act(() => {
      for (let i = 0; i < 50; i++) player.report({ ...REPORT, left: i / 100 })
    })
    expect(onRender).not.toHaveBeenCalled()
  })

  it('counts from zero after a new Play, but not after an interruption', () => {
    change(PLAYING)
    render(<App />)
    act(() => player.report(REPORT))
    change({ status: 'input-lost' })
    change({ status: 'starting' })
    expect(fault('lost')).toHaveTextContent('3')
    change({ status: 'ready' })
    change({ status: 'starting' })
    expect(fault('lost')).toHaveTextContent('0')
  })

  it('says in words when the signal clips', () => {
    change(PLAYING)
    render(<App />)
    expect(screen.queryByText(/^Clipping/)).not.toBeInTheDocument()
    act(() => player.report({ ...REPORT, right: 1 }))
    expect(screen.getByText(/^Clipping on the right/)).toBeInTheDocument()
  })

  it('shows the real devices and sample rates', () => {
    change(PLAYING)
    render(<App />)
    const path = within(screen.getByRole('group', { name: 'Path of the sound' }))
    for (const text of ['USB AUDIO CODEC', '48 kHz', 'MacBook Pro Speakers (Built-in)', '44.1 kHz', 'converted from 48 kHz']) {
      expect(path.getByText(text)).toBeInTheDocument()
    }
  })

  it('does not call different rates the same when the browser converts first', () => {
    change({ ...PLAYING, info: { ...PLAYING.info!, inputRate: 44100, contextRate: 48000, outputRate: 48000 } })
    render(<App />)
    expect(screen.getByText('converted from 44.1 kHz')).toBeInTheDocument()
  })

  it('sets the buffer, and never leaves it without a choice', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('radio', { name: 'Long' }))
    expect(player.setBuffer).toHaveBeenCalledWith('long')
    await userEvent.click(screen.getByRole('radio', { name: 'Normal' }))
    expect(player.setBuffer).toHaveBeenCalledOnce()
  })

  it('explains basic mode and offers no buffer there', () => {
    player.canSetBuffer = false
    render(<App />)
    expect(screen.getByText('Basic mode')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'About Basic mode' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Long' })).not.toBeInTheDocument()
    expect(screen.getByText('automatic')).toBeInTheDocument()
    change(PLAYING)
    change({ status: 'ready', info: null })
    expect(screen.getByText('automatic')).toBeInTheDocument()
    expect(fault('underruns')).toHaveTextContent('not measured')
  })
})
