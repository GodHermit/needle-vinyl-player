import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineLink } from '../lib/audio/native'
import type { OutputState } from '../lib/audio/native-protocol'
import { connectOutput, loadOutputSettings, possibleWay, setOutputSettings, setOwnVolume, useOutput } from './output-settings'
import { engineLink, player } from './store'

vi.mock('./store', () => {
  const state = { outputId: 'pods', volume: 100 }
  const listeners: (() => void)[] = []
  const change = (changes: Partial<typeof state>) => {
    Object.assign(state, changes)
    listeners.forEach((listener) => listener())
  }
  return {
    engineLink: { tell: vi.fn(), send: vi.fn(), onOutputState: () => {} },
    player: {
      state,
      onState: (listener: () => void) => listeners.push(listener),
      setVolume: (volume: number) => change({ volume }),
      selectOutput: (outputId: string) => change({ outputId }),
    },
  }
})

const DEFAULTS = { way: 'direct', sides: true, matchRate: true, ownVolume: false }

afterEach(() => localStorage.clear())

describe('loadOutputSettings', () => {
  it('reads what was saved', () => {
    const settings = { way: 'spatial', sides: false, matchRate: false, ownVolume: true }
    localStorage.setItem('needle-output', JSON.stringify(settings))
    expect(loadOutputSettings()).toEqual(settings)
  })

  it('falls back to the defaults', () => {
    expect(loadOutputSettings()).toEqual(DEFAULTS)
    for (const damaged of ['{"way', 'null', '7', '{"way":"loud","sides":0,"matchRate":"no","ownVolume":1}']) {
      localStorage.setItem('needle-output', damaged)
      expect(loadOutputSettings()).toEqual(DEFAULTS)
    }
  })
})

it('needs a chosen output for exclusive use', () => {
  expect(possibleWay('exclusive', 'default')).toBe('direct')
  expect(possibleWay('exclusive', 'pods')).toBe('exclusive')
  expect(possibleWay('spatial', 'default')).toBe('spatial')
})

describe('connectOutput', () => {
  const link = engineLink as unknown as EngineLink
  const PODS: OutputState = { sinkId: 'pods', rate: 48_000, volume: 0.2, way: 'direct', gain: 1, mono: false }
  const shown = () => useOutput.getState().state?.volume

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] })
    useOutput.setState({ settings: { way: 'direct', sides: true, matchRate: true, ownVolume: true }, state: null })
    player.setVolume(100)
    void player.selectOutput('pods')
    connectOutput(link)
    vi.mocked(link.tell).mockClear()
  })
  afterEach(() => {
    vi.runAllTimers()
    vi.useRealTimers()
  })

  it('tells the engine about every new choice', () => {
    void player.selectOutput('default')
    expect(link.tell).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'settings', sinkId: '', gain: 1 }))
    setOutputSettings({ way: 'spatial' })
    expect(link.tell).toHaveBeenLastCalledWith(
      expect.objectContaining({ settings: { way: 'spatial', sides: true, matchRate: true, ownVolume: true } }),
    )
    expect(loadOutputSettings().way).toBe('spatial')
  })

  it('does not let the slider jump back while it moves, but ends with the truth', () => {
    link.onOutputState(PODS)
    setOwnVolume(60)
    expect(link.send).toHaveBeenLastCalledWith({ type: 'own-volume', sinkId: 'pods', volume: 0.6 })
    link.onOutputState({ ...PODS, volume: 0.3 })
    expect(shown()).toBe(0.6)
    // The output has rounded it, and says so only once.
    link.onOutputState({ ...PODS, volume: 0.5625 })
    expect(shown()).toBe(0.6)
    vi.advanceTimersByTime(500)
    expect(shown()).toBe(0.5625)
  })

  it('goes on quietly on an output without a volume of its own', () => {
    link.onOutputState(PODS)
    link.onOutputState({ ...PODS, sinkId: 'monitor', volume: null })
    expect(player.state.volume).toBe(20)
    // Only once: from here on the slider is that of Needle.
    player.setVolume(70)
    link.onOutputState({ ...PODS, sinkId: 'monitor', volume: null, gain: 0.49 })
    expect(player.state.volume).toBe(70)
  })

  it('remembers that volume while nothing is connected', () => {
    link.onOutputState(PODS)
    link.onOutputState({ ...PODS, rate: 0, volume: null })
    expect(player.state.volume).toBe(100)
    link.onOutputState({ ...PODS, sinkId: 'monitor', volume: null })
    expect(player.state.volume).toBe(20)
  })

  it('leaves the volume of Needle alone when the output has nothing to do with it', () => {
    setOutputSettings({ ownVolume: false })
    link.onOutputState(PODS)
    link.onOutputState({ ...PODS, sinkId: 'monitor', volume: null })
    expect(player.state.volume).toBe(100)
  })
})
