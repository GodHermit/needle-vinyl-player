import { act, render, screen, within } from '@testing-library/react'
import { Profiler } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { PlayerState } from './lib/audio/player'
import type { Report } from './lib/audio/types'
import { SessionLog } from './lib/audio/session-log'
import { FLAT, TONE_PRESETS } from './lib/audio/tone'
import { player as realPlayer, usePlayer } from './state'
import { useLooks } from './state/looks'
import { setView } from './state/view'

vi.mock('./state', async () => {
  const { create } = await import('zustand')
  const { SessionLog } = await import('./lib/audio/session-log')
  const store = create(() => ({}))
  const listeners = new Set<(report: unknown) => void>()
  return {
    usePlayer: store,
    player: {
      get state() {
        return store.getState()
      },
      canSetBuffer: true,
      bufferSizes: ['off', 'tiny', 'short', 'normal', 'long'],
      canChooseOutput: true,
      requestAccess: vi.fn(),
      selectInput: vi.fn(),
      selectOutput: vi.fn(),
      readSpectrum: () => null,
      setVolume: vi.fn(),
      setTone: vi.fn(),
      setBuffer: vi.fn(),
      play: vi.fn(),
      stop: vi.fn(),
      onReport(listener: (report: unknown) => void) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      log: new SessionLog(),
      report(report: Report) {
        this.log.add(report, 1)
        listeners.forEach((listener) => listener(report))
      },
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
  tone: FLAT,
  customTone: null,
  buffer: 'normal',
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
const figure = (name: string) => document.querySelector(`[data-figure="${name}"]`)

beforeEach(() => {
  vi.clearAllMocks()
  setView({ theme: 'system', instructions: true })
  localStorage.clear()
  useLooks.setState([], true)
  player.log = new SessionLog()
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
    expect(screen.getByRole('radio', { name: /^System default/ })).toHaveTextContent('Now MacBook Pro Speakers')
  })

  it('explains why the output cannot be chosen in some browsers', () => {
    player.canChooseOutput = false
    render(<App />)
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

  it('still works after an output was clicked', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('radio', { name: /^System default/ }))
    await userEvent.keyboard(' ')
    expect(player.play).toHaveBeenCalledOnce()
  })

  it('belongs to the focused control', async () => {
    render(<App />)
    act(() => screen.getByRole('button', { name: 'About Turntable' }).focus())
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

describe('outputs', () => {
  it('moves the music with one click, and offers no device that is not there', async () => {
    change({ outputs: [...READY.outputs, { id: 'dac', label: 'Desk DAC (1234:abcd)', connected: true }] })
    render(<App />)
    const group = within(screen.getByRole('radiogroup', { name: 'Play through:' }))
    expect(group.getByRole('radio', { name: /^System default/ })).toBeChecked()
    expect(group.getByRole('radio', { name: /^AirPods Pro/ })).toBeDisabled()
    expect(group.getByRole('radio', { name: /^AirPods Pro/ })).toHaveTextContent('Not connected')
    await userEvent.click(group.getByRole('radio', { name: /^Desk DAC/ }))
    expect(player.selectOutput).toHaveBeenCalledWith('dac')
  })
})

describe('sound', () => {
  const preset = () => screen.getByRole('combobox', { name: 'Sound:' })
  const open = async () => {
    act(() => preset().focus())
    await userEvent.keyboard('{Enter}')
  }

  it('changes with a preset', async () => {
    render(<App />)
    expect(preset()).toHaveTextContent('Flat')
    await open()
    expect(screen.getByRole('option', { name: 'Custom' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(screen.getByRole('option', { name: 'Warm' }))
    expect(player.setTone).toHaveBeenCalledWith(TONE_PRESETS.warm)
  })

  it('is adjusted band by band, starting from the preset, and reset', async () => {
    change({ tone: TONE_PRESETS.warm })
    render(<App />)
    expect(screen.queryByRole('slider', { name: '12 kHz' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Adjust' }))
    const treble = screen.getByRole('slider', { name: '12 kHz' })
    expect(treble).toHaveAttribute('aria-valuetext', '−3 dB')
    act(() => treble.focus())
    await userEvent.keyboard('{ArrowUp}')
    expect(player.setTone).toHaveBeenLastCalledWith(TONE_PRESETS.warm.with(9, -2))
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(player.setTone).toHaveBeenLastCalledWith(FLAT)
    await userEvent.click(screen.getByRole('button', { name: 'Adjust' }))
    expect(screen.queryByRole('slider', { name: '12 kHz' })).not.toBeInTheDocument()
  })

  it('offers what was made by hand next to the presets', async () => {
    const own = FLAT.with(0, 1)
    change({ tone: own, customTone: own })
    render(<App />)
    expect(preset()).toHaveTextContent('Custom')
    change({ tone: FLAT })
    await open()
    await userEvent.click(screen.getByRole('option', { name: 'Custom' }))
    expect(player.setTone).toHaveBeenCalledWith(own)
  })
})

describe('name and icon of an output', () => {
  const edit = (name: string) => userEvent.click(screen.getByRole('button', { name: `Change name and icon of ${name}` }))

  it('can be changed, even of one that is not connected, and changed back', async () => {
    render(<App />)
    await edit('AirPods Pro')
    await userEvent.type(screen.getByRole('textbox', { name: 'Name:' }), 'My pods')
    await userEvent.click(screen.getByRole('radio', { name: 'Living room' }))
    expect(player.play).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('textbox', { name: 'Name:' }))
    await userEvent.keyboard('{Enter}')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    const tile = screen.getByRole('radio', { name: /^My pods/ })
    expect(tile.querySelector('.lucide-sofa')).toBeInTheDocument()
    expect(player.selectOutput).not.toHaveBeenCalled()

    await edit('My pods')
    await userEvent.click(screen.getByRole('button', { name: 'Back to “AirPods Pro”' }))
    expect(screen.getByRole('textbox', { name: 'Name:' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('radio', { name: /^AirPods Pro/ }).querySelector('.lucide-earbuds')).toBeInTheDocument()
  })

  it('is used wherever the output is mentioned', () => {
    useLooks.setState([{ id: 'airpods', label: 'AirPods Pro (Bluetooth)', name: 'My pods', icon: null }], true)
    change({ status: 'output-lost', outputId: 'airpods', systemOutput: 'AirPods Pro (Bluetooth)' })
    render(<App />)
    expect(screen.getByRole('status')).toHaveTextContent(/^My pods is disconnected/)
    expect(screen.getByRole('radio', { name: /^System default/ })).toHaveTextContent('Now My pods')
  })

  it('lets Shift+Tab pass through the outputs', async () => {
    change({ outputs: READY.outputs.map((output) => ({ ...output, connected: true })), outputId: 'airpods' })
    render(<App />)
    act(() => screen.getByRole('button', { name: 'Show details' }).focus())
    const visited: (string | null)[] = []
    for (let i = 0; i < 5; i++) {
      await userEvent.tab({ shift: true })
      visited.push(document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent)
    }
    expect(visited).toEqual([
      'Change name and icon of AirPods Pro',
      'AirPods ProBluetooth',
      'System defaultNow MacBook Pro Speakers',
      'About Play through',
      'Volume',
    ])
  })

  it('cannot be changed for the system default', () => {
    render(<App />)
    expect(screen.queryByRole('button', { name: /icon of System default/ })).not.toBeInTheDocument()
  })
})

describe('settings', () => {
  const open = () => userEvent.click(screen.getByRole('button', { name: 'Settings' }))

  it('change the theme', async () => {
    render(<App />)
    await open()
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked()
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(screen.getByRole('img', { name: 'love' })).toHaveTextContent('🤍')
    await userEvent.click(screen.getByRole('radio', { name: 'Light' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  })

  it('hide the instructions, but not the title, and bring them back', async () => {
    render(<App />)
    await open()
    const instructions = screen.getByRole('switch', { name: 'Show instructions' })
    expect(instructions).toBeChecked()
    await userEvent.click(instructions)
    expect(screen.queryByText('1. Plug in')).not.toBeInTheDocument()
    expect(screen.queryByText(/Nothing is recorded or sent/)).not.toBeInTheDocument()
    expect(screen.getByText('Your USB turntable, on any speakers or headphones.')).toBeInTheDocument()
    await userEvent.click(instructions)
    expect(screen.getByText('1. Plug in')).toBeInTheDocument()
  })

  it('keep the Space key for themselves', async () => {
    render(<App />)
    await open()
    act(() => screen.getByRole('switch').focus())
    await userEvent.keyboard(' ')
    expect(screen.getByRole('switch')).not.toBeChecked()
    expect(player.play).not.toHaveBeenCalled()
  })
})

describe('details', () => {
  const show = () => userEvent.click(screen.getByRole('button', { name: 'Show details' }))

  it('are hidden until asked for, and stay the way they were left', async () => {
    const { unmount } = render(<App />)
    expect(screen.queryByText('Highest peak')).not.toBeInTheDocument()
    await show()
    expect(screen.getByText('Highest peak')).toBeVisible()
    unmount()
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'Hide details' }))
    expect(screen.queryByText('Highest peak')).not.toBeInTheDocument()
  })

  it('show what was measured before they were opened, and after Stop', async () => {
    change(PLAYING)
    render(<App />)
    act(() => player.report(REPORT))
    await show()
    expect(figure('highest')).toHaveTextContent('-6.0 dB')
    expect(figure('underruns')).toHaveTextContent('1')
    expect(figure('outputDropouts')).toHaveTextContent('not measured')
    expect(screen.getByText('00:01 Underruns: 1, Overflows: 2, Lost 10 ms blocks: 3')).toBeInTheDocument()
    expect(screen.getByText('44100 Hz')).toBeInTheDocument()
    change({ status: 'ready', info: null })
    expect(figure('underruns')).toHaveTextContent('1')
  })

  it('set the buffer, except in basic mode', async () => {
    render(<App />)
    await show()
    expect(screen.getByRole('combobox', { name: 'Buffer:' })).toHaveTextContent('Normal (600 ms)')
    expect(screen.queryByText('Basic mode')).not.toBeInTheDocument()
    act(() => screen.getByRole('combobox', { name: 'Buffer:' }).focus())
    await userEvent.keyboard('{Enter}{ArrowDown}{Enter}')
    expect(player.setBuffer).toHaveBeenCalledWith('long')
    change({ buffer: 'tiny' })
    expect(screen.getByRole('combobox', { name: 'Buffer:' })).toHaveTextContent('Very short (100 ms, may click)')
    change({ buffer: 'off' })
    expect(screen.getByRole('combobox', { name: 'Buffer:' })).toHaveTextContent('Off (0 ms, may click)')
  })

  it('explain basic mode', async () => {
    player.canSetBuffer = false
    render(<App />)
    expect(screen.getByRole('button', { name: 'About Basic mode' })).toBeInTheDocument()
    await show()
    expect(screen.getByRole('combobox', { name: 'Buffer:' })).toBeDisabled()
    expect(screen.getByText('This browser manages the buffer itself.')).toBeInTheDocument()
  })
})

describe('equalizer', () => {
  /** Runs the frames that were asked for, by hand. */
  const frames = () => {
    let waiting: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => waiting.push(callback))
    vi.stubGlobal('cancelAnimationFrame', () => {
      waiting = []
    })
    return {
      get waiting() {
        return waiting.length
      },
      run(now: number) {
        const due = waiting
        waiting = []
        due.forEach((callback) => callback(now))
      },
    }
  }
  afterEach(() => vi.unstubAllGlobals())

  it('does not render the page for frames and level reports', async () => {
    localStorage.setItem('needle-details', 'open')
    const animation = frames()
    change(PLAYING)
    const onRender = vi.fn()
    render(
      <Profiler id="page" onRender={onRender}>
        <App />
      </Profiler>,
    )
    // The first one brings new events, which are rendered; React settles with the second.
    act(() => player.report(REPORT))
    act(() => player.report(REPORT))
    onRender.mockClear()
    act(() => {
      for (let i = 0; i < 50; i++) {
        player.report({ ...REPORT, left: i / 100 })
        animation.run(i * 40)
      }
    })
    expect(figure('level')).toHaveTextContent('-6.2 dB / -12.0 dB')
    expect(animation.waiting).toBe(1)
    expect(onRender).not.toHaveBeenCalled()
  })

  it('rests while nothing plays', () => {
    const animation = frames()
    render(<App />)
    // Each topic of "How it works" asks for a single frame when it appears; an animation would ask again.
    animation.run(0)
    expect(animation.waiting).toBe(0)
    change(PLAYING)
    expect(animation.waiting).toBe(1)
    change({ status: 'ready', info: null })
    expect(animation.waiting).toBe(0)
  })
})
