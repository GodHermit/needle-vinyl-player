import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectMediaKeys } from './media-keys'
import type { PlayerState } from './player'
import type { Status } from './status'

const handlers: Partial<Record<MediaSessionAction, () => void>> = {}

class FakeAudio {
  static made: FakeAudio[] = []
  loop = false
  paused = true
  sink = ''
  error: object | null = null
  load = () => {
    this.error = null
  }
  constructor() {
    FakeAudio.made.push(this)
  }
  play = () => {
    this.paused = false
    return Promise.reject(new DOMException('', 'NotAllowedError'))
  }
  pause = () => {
    this.paused = true
  }
  setSinkId = (sink: string) => {
    this.sink = sink
    return Promise.reject(new DOMException('', 'NotFoundError'))
  }
}

function setup() {
  let listener: (state: PlayerState) => void = () => {}
  const player = {
    onState: (next: typeof listener) => {
      listener = next
      return () => true
    },
    play: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
  }
  connectMediaKeys(player)
  const change = (status: Status, outputId = 'default') => listener({ status, outputId } as PlayerState)
  return { player, change }
}

beforeEach(() => {
  FakeAudio.made = []
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('MediaMetadata', class {})
  Object.defineProperty(navigator, 'mediaSession', {
    configurable: true,
    value: {
      setActionHandler: (action: MediaSessionAction, handler: () => void) => {
        handlers[action] = handler
      },
      setPositionState: vi.fn(),
    },
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaSession')
})

describe('media keys', () => {
  it('play and stop the music', () => {
    const { player } = setup()
    handlers.play?.()
    expect(player.play).toHaveBeenCalledOnce()
    handlers.pause?.()
    handlers.stop?.()
    expect(player.stop).toHaveBeenCalledTimes(2)
  })

  it('are claimed by a silent sound that starts with the music and is kept, paused, after Stop', () => {
    const { change } = setup()
    change('ready')
    expect(FakeAudio.made).toHaveLength(0)
    change('starting')
    const [audio] = FakeAudio.made
    expect(audio).toMatchObject({ paused: false, loop: true })
    change('playing')
    change('input-lost')
    expect(audio.paused).toBe(false)
    change('ready')
    expect(audio.paused).toBe(true)
    change('starting')
    expect(audio.paused).toBe(false)
    expect(FakeAudio.made).toHaveLength(1)
  })

  it('follow the music to another output', () => {
    const { change } = setup()
    change('starting', 'pods')
    const [audio] = FakeAudio.made
    expect(audio.sink).toBe('pods')
    change('playing', 'default')
    expect(audio.sink).toBe('')
  })

  it('survive an output that broke the silent sound', () => {
    const { change } = setup()
    change('starting')
    const [audio] = FakeAudio.made
    audio.error = {}
    change('output-lost')
    change('starting')
    expect(audio).toMatchObject({ paused: false, error: null })
  })

  it('are left alone in a browser without them', () => {
    Reflect.deleteProperty(navigator, 'mediaSession')
    expect(() => setup()).not.toThrow()
  })
})
