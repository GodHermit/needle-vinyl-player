import { describe, expect, it } from 'vitest'
import type { PlayerState } from '../lib/audio/player'
import type { FailureKind } from '../lib/audio/failure'
import type { SessionInfo } from '../lib/audio/types'
import type { Status } from '../lib/audio/status'
import type { OutputState } from '../lib/audio/native-protocol'
import { FLAT } from '../lib/audio/tone'
import { describePath, inputNotices, outputNotices, statusMessage, wayNotice } from './messages'

const device = (label: string, connected = true) => ({ id: label, label, connected })

/** The type makes sure that no status is left out. */
const EVERY_STATUS: Record<Status, true> = {
  'needs-permission': true,
  'permission-denied': true,
  'no-turntable': true,
  ready: true,
  starting: true,
  playing: true,
  quiet: true,
  'low-signal': true,
  'input-lost': true,
  'output-lost': true,
  error: true,
}
const STATUSES = Object.keys(EVERY_STATUS) as Status[]

const usb = 'USB AUDIO  CODEC (08bb:29c0)'
const builtIn = 'MacBook Pro Microphone (Built-in)'
const airpods = 'AirPods Pro (Bluetooth)'
const speakers = 'MacBook Pro Speakers (Built-in)'

const state = (changes: Partial<PlayerState>) =>
  ({
    status: 'ready',
    failure: null,
    inputs: [usb, builtIn, airpods].map((label) => device(label)),
    inputId: usb,
    outputs: [{ id: 'default', label: 'System default', connected: true }, device(airpods), device(speakers)],
    outputId: 'default',
    systemOutput: airpods,
    info: null,
    outputUnstable: false,
    ...changes,
  }) as PlayerState

const info = (changes: Partial<SessionInfo>): SessionInfo => ({
  mode: 'full',
  inputRate: 48000,
  contextRate: 48000,
  outputRate: 48000,
  channels: 2,
  warnings: [],
  ...changes,
})

describe('status message', () => {
  it('has its own sentence for every status', () => {
    const messages = STATUSES.map((status) => statusMessage(state({ status })))
    expect(messages.every((message) => /[.…]$/.test(message))).toBe(true)
    expect(new Set(messages).size).toBe(STATUSES.length)
  })

  it('tells where the LINE switch is when the signal is very low', () => {
    expect(statusMessage(state({ status: 'low-signal' }))).toBe(
      'Very quiet. Check that the switch on the back of the turntable is set to LINE.',
    )
  })

  it('names the output that disappeared, without technical ids', () => {
    const message = statusMessage(
      state({ status: 'output-lost', outputs: [device('Desk DAC (1234:abcd)', false)], outputId: 'Desk DAC (1234:abcd)' }),
    )
    expect(message).toMatch(/^Desk DAC is disconnected/)
  })

  it('does not call an output disconnected when it only failed to start', () => {
    expect(statusMessage(state({ status: 'output-lost', outputId: airpods }))).toMatch(/is not playing\. Press Play/)
  })

  it('explains each failure differently', () => {
    const kinds: FailureKind[] = ['input-missing', 'input-busy', 'input-silent', 'output', 'unknown']
    const messages = kinds.map((failure) => statusMessage(state({ status: 'error', failure })))
    expect(new Set(messages).size).toBe(kinds.length)
  })

  it('says so when access was given but there is no input at all', () => {
    expect(statusMessage(state({ status: 'needs-permission', failure: 'input-missing' }))).toMatch(/^No audio input/)
    expect(statusMessage(state({ status: 'needs-permission' }))).toMatch(/^Plug in/)
  })
})

describe('input warnings', () => {
  it('has none for a turntable without processing', () => {
    expect(inputNotices(state({ info: info({}) }))).toEqual([])
  })

  it('warns about call quality for Bluetooth microphones', () => {
    expect(inputNotices(state({ inputId: airpods }))).toEqual([expect.stringContaining('call quality')])
  })

  it('names the processing that stayed on, and mono', () => {
    const notices = inputNotices(state({ info: info({ warnings: ['noise-suppression', 'auto-gain', 'mono'] }) }))
    expect(notices[0]).toContain('noise suppression, automatic volume')
    expect(notices[1]).toContain('mono')
  })

  it('blames the macOS microphone mode only for voice isolation', () => {
    const advice = (...warnings: SessionInfo['warnings']) => inputNotices(state({ info: info({ warnings }) }))[0]
    expect(advice('voice-isolation')).toContain('microphone mode')
    expect(advice('echo-cancellation')).not.toContain('microphone mode')
  })
})

describe('output warnings', () => {
  it('warns about feedback for a microphone with speakers', () => {
    expect(outputNotices(state({ inputId: builtIn, outputId: speakers }))).toEqual([expect.stringContaining('howl')])
    expect(outputNotices(state({ inputId: usb, outputId: speakers }))).toEqual([])
  })

  it('looks at the device behind "System default"', () => {
    expect(outputNotices(state({ inputId: builtIn, systemOutput: speakers }))).toHaveLength(1)
    expect(outputNotices(state({ outputUnstable: true }))).toEqual([expect.stringContaining('Bluetooth devices')])
  })

  it('gives other advice when the output is not Bluetooth', () => {
    expect(outputNotices(state({ outputUnstable: true, outputId: speakers }))).toEqual([
      expect.stringContaining('Close busy apps'),
    ])
  })
})

describe('wayNotice', () => {
  it('says what the way means for the rest of the Mac', () => {
    expect(wayNotice('direct', { way: 'direct' }, 'AirPods Pro')).toEqual([])
    expect(wayNotice('spatial', null, 'AirPods Pro')[0]).toContain('Head Tracked')
    expect(wayNotice('exclusive', { way: null }, 'AirPods Pro')[0]).toContain('silent on AirPods Pro')
  })

  it('says so when an output cannot be used by one app alone', () => {
    expect(wayNotice('exclusive', { way: 'direct' }, 'AirPods Pro')[0]).toContain('plays directly')
  })
})

describe('describePath', () => {
  const info = { mode: 'native', inputRate: 48_000, contextRate: 48_000, outputRate: 48_000, channels: 2, warnings: [] } as const
  const output = { sinkId: '', rate: 48_000, volume: 0.5, way: 'direct', gain: 1, mono: false } as const
  const path = (
    { volume = 100, outputRate = 48_000, bass = 0, ownVolume = false }: { volume?: number; outputRate?: number; bass?: number; ownVolume?: boolean },
    state: Partial<OutputState> = {},
  ) =>
    describePath(
      { info: { ...info, warnings: [], outputRate }, tone: FLAT.map((v, i) => (i === 0 ? bass : v)), volume },
      { ownVolume },
      { ...output, ...state },
    )

  it('only promises unchanged samples when that is true', () => {
    const promise = 'Every sample reaches the output unchanged.'
    expect(path({})).toEqual({ needle: 'Changes nothing', converted: false, summary: promise })
    expect(path({ volume: 40, ownVolume: true })?.summary).toBe(promise)
    expect(path({ volume: 40 }, { gain: 0.16 })).toMatchObject({ needle: 'Volume 40%' })
    // The output has no volume, so Needle turns the music down after all.
    expect(path({ volume: 40, ownVolume: true }, { volume: null, gain: 0.16 })).toMatchObject({ needle: 'Volume 40%' })
    // The output could not go down far enough.
    expect(path({ ownVolume: true }, { gain: 0.5 })).toMatchObject({ needle: 'Turns it down' })
    expect(path({}, { mono: true })).toMatchObject({ needle: 'Mixes both sides', summary: expect.stringContaining('one speaker') })
    for (const change of [{ bass: 3 }, { outputRate: 44_100 }]) expect(path(change)?.summary).not.toBe(promise)
    for (const state of [{ gain: 0.5 }, { mono: true }]) expect(path({}, state)?.summary).not.toBe(promise)
    expect(path({}, { way: 'spatial' })?.summary).toContain('Spatial Audio')
  })

  it('knows nothing while nothing plays', () => {
    expect(path({}, { way: null })).toBeNull()
  })
})
