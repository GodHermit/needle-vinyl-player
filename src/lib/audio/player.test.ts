import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUFFER_SIZES } from './constants'
import type { DeviceInfo } from './devices'
import { Player, volumeToGain } from './player'
import type { Settings } from './player'
import { AudioFailure } from './failure'
import type { SessionEvents, SessionOptions } from './session'
import { FLAT, TONE_PRESETS } from './tone'
import type { Tone } from './tone'
import type { Report } from './types'

const info = (kind: MediaDeviceKind, deviceId: string, label: string): DeviceInfo => ({ kind, deviceId, label })

const USB = info('audioinput', 'usb', 'USB Audio CODEC (08bb:2902)')
const MIC = info('audioinput', 'mic', 'MacBook Pro Microphone (Built-in)')
const PODS = info('audiooutput', 'pods', 'AirPods Pro (Bluetooth)')
const SPEAKERS = info('audiooutput', 'speakers', 'MacBook Pro Speakers (Built-in)')

const NOTHING: Settings = { input: null, output: null, volume: 100, tone: FLAT, customTone: null, buffer: 'normal' }

class FakeSession {
  gain: number
  sinkId: string
  closed = false
  openResult: Promise<void> = Promise.resolve()
  readonly options: SessionOptions
  readonly events: SessionEvents

  constructor(options: SessionOptions, events: SessionEvents) {
    this.options = options
    this.events = events
    this.gain = options.gain
    this.sinkId = options.sinkId
  }
  open = () => this.openResult
  setGain = (gain: number) => {
    this.gain = gain
  }
  tone: Tone = FLAT
  setTone = (tone: Tone) => {
    this.tone = tone
  }
  bufferSeconds = 0
  setBuffer = (seconds: number) => {
    this.bufferSeconds = seconds
  }
  refreshOutput = vi.fn()
  readSpectrum = () => null
  setOutput = async (sinkId: string) => {
    this.sinkId = sinkId
  }
  close = async () => {
    this.closed = true
  }
}

function setup({
  devices = [MIC, USB, SPEAKERS, PODS],
  access = 'granted' as PermissionState,
  settings = NOTHING,
  bufferSizes = BUFFER_SIZES,
} = {}) {
  const sessions: FakeSession[] = []
  let deviceChange = () => {}
  let clock = 0
  const world = {
    devices,
    access,
    /** Result of opening the next sessions. */
    open: () => Promise.resolve(),
    requestAccess: vi.fn(() => Promise.resolve()),
    sessions,
    player: null as unknown as Player,
    get last() {
      return sessions[sessions.length - 1]
    },
    async plug(...next: DeviceInfo[]) {
      world.devices = next
      deviceChange()
      await settle()
    },
    report(change: Partial<Report>, seconds = 0.04) {
      clock += seconds * 1000
      world.last.events.onReport({ ...REPORT, ...change })
    },
  }
  world.player = new Player(
    {
      canChooseOutput: true,
      canSetBuffer: true,
      engine: 'browser',
      bufferSizes,
      requestAccess: () => world.requestAccess(),
      queryAccess: async () => world.access,
      onAccessChange: () => {},
      enumerateDevices: async () => world.devices,
      onDeviceChange: (listener) => {
        deviceChange = listener
      },
      createSession: (options, events) => {
        const session = new FakeSession(options, events)
        session.openResult = world.open()
        session.openResult.catch(() => {})
        sessions.push(session)
        return session
      },
      now: () => clock,
    },
    settings,
  )
  return world
}

const REPORT: Report = {
  left: 0,
  right: 0,
  buffer: {
    buffering: false,
    fillMs: 300,
    lowestMs: 290,
    highestMs: 310,
    underruns: 0,
    overflows: 0,
    recentres: 0,
  },
  lost: 0,
  outputDropouts: 0,
}

const withCounts = (underruns: number, lost: number): Report => ({
  ...REPORT,
  buffer: { ...REPORT.buffer!, underruns },
  lost,
})

const settle = () => vi.advanceTimersByTimeAsync(0)

async function playing(options?: Parameters<typeof setup>[0]) {
  const world = setup(options)
  await world.player.init()
  await world.player.play()
  expect(world.player.state.status).toBe('playing')
  return world
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('access', () => {
  it('asks only when told to, then lists the devices and picks the turntable', async () => {
    const { player, requestAccess } = setup({ access: 'prompt' })
    await player.init()
    expect(player.state.status).toBe('needs-permission')
    expect(requestAccess).not.toHaveBeenCalled()
    await player.requestAccess()
    expect(player.state).toMatchObject({ status: 'ready', inputId: 'usb', outputId: 'default' })
  })

  it('reports a refusal, and recovers when access is granted later', async () => {
    const world = setup({ access: 'prompt' })
    world.requestAccess.mockRejectedValueOnce(new AudioFailure('permission'))
    await world.player.init()
    await world.player.requestAccess()
    expect(world.player.state.status).toBe('permission-denied')
    await world.player.requestAccess()
    expect(world.player.state.status).toBe('ready')
  })

  it('stays blocked when an output is picked after access was taken away', async () => {
    const world = setup({ access: 'denied' })
    await world.player.init()
    world.player.state.outputs.push({ id: 'pods', label: PODS.label, connected: true })
    await world.player.selectOutput('pods')
    expect(world.player.state.outputId).toBe('pods')
    expect(world.player.state.status).toBe('permission-denied')
  })

  it('keeps offering access when nothing is plugged in yet', async () => {
    const world = setup({ access: 'prompt' })
    world.requestAccess.mockRejectedValueOnce(new AudioFailure('input-missing'))
    await world.player.init()
    await world.player.requestAccess()
    expect(world.player.state).toMatchObject({ status: 'needs-permission', failure: 'input-missing' })
    await world.player.requestAccess()
    expect(world.player.state).toMatchObject({ status: 'ready', failure: null })
  })

  it('lists the devices when only the default input is busy', async () => {
    const world = setup()
    world.requestAccess.mockRejectedValueOnce(new AudioFailure('input-busy'))
    await world.player.requestAccess()
    expect(world.player.state).toMatchObject({ status: 'ready', inputId: 'usb' })
  })

  it('never starts by itself, even with everything remembered', async () => {
    const world = setup({
      settings: { ...NOTHING, input: { id: 'usb', label: USB.label }, output: { id: 'pods', label: PODS.label }, volume: 40, buffer: 'long' },
    })
    await world.player.init()
    expect(world.player.state).toMatchObject({ status: 'ready', inputId: 'usb', outputId: 'pods', volume: 40, buffer: 'long' })
    expect(world.sessions).toHaveLength(0)
  })
})

describe('choosing devices', () => {
  it('finds no turntable among microphones, but accepts one the user picks', async () => {
    const { player } = setup({ devices: [MIC, SPEAKERS] })
    await player.init()
    expect(player.state).toMatchObject({ status: 'no-turntable', inputId: null })
    await player.selectInput('mic')
    expect(player.state).toMatchObject({ status: 'ready', inputId: 'mic' })
  })

  it('notices a turntable plugged in while idle', async () => {
    const world = setup({ devices: [MIC, SPEAKERS] })
    await world.player.init()
    await world.plug(MIC, USB, SPEAKERS)
    expect(world.player.state).toMatchObject({ status: 'ready', inputId: 'usb' })
    expect(world.sessions).toHaveLength(0)
  })

  it('restarts with a newly picked input and switches outputs without restarting', async () => {
    const world = await playing()
    await world.player.selectOutput('pods')
    expect(world.last.sinkId).toBe('pods')
    expect(world.sessions).toHaveLength(1)
    await world.player.selectInput('mic')
    expect(world.sessions[0].closed).toBe(true)
    expect(world.last.options).toMatchObject({ inputId: 'mic', sinkId: 'pods' })
    expect(world.player.state.status).toBe('playing')
  })

  const LINE_IN = info('audioinput', 'line', 'Scarlett 2i2 USB')

  it('plays the last pick when inputs are changed quickly', async () => {
    const world = await playing({ devices: [MIC, USB, LINE_IN, SPEAKERS] })
    await Promise.all([world.player.selectInput('mic'), world.player.selectInput('line')])
    expect(world.player.state).toMatchObject({ status: 'playing', inputId: 'line' })
    expect(world.sessions.filter((s) => !s.closed).map((s) => s.options.inputId)).toEqual(['line'])
  })

  it('obeys Play and Stop pressed right after picking an input', async () => {
    const world = await playing({ devices: [MIC, USB, LINE_IN, SPEAKERS] })
    await Promise.all([world.player.selectInput('line'), world.player.play()])
    expect(world.sessions.filter((s) => !s.closed).map((s) => s.options.inputId)).toEqual(['line'])
    await Promise.all([world.player.selectInput('usb'), world.player.stop()])
    expect(world.player.state).toMatchObject({ status: 'ready', inputId: 'usb' })
    expect(world.sessions.every((s) => s.closed)).toBe(true)
  })

  it('remembers the chosen input while another one stands in for it', async () => {
    const world = setup({ devices: [USB, LINE_IN, SPEAKERS] })
    await world.player.init()
    await world.player.selectInput('line')
    await world.plug(USB, SPEAKERS)
    expect(world.player.state.inputId).toBe('usb')
    expect(world.player.settings.input?.id).toBe('line')
    await world.plug(USB, LINE_IN, SPEAKERS)
    expect(world.player.state.inputId).toBe('line')
  })

  it('changes the buffer while playing, and uses it for the next Play', async () => {
    const world = await playing()
    expect(world.last.options.bufferSeconds).toBe(0.6)
    world.player.setBuffer('long')
    expect(world.last.bufferSeconds).toBe(1.5)
    expect(world.player.settings.buffer).toBe('long')
    await world.player.stop()
    await world.player.play()
    expect(world.last.options.bufferSeconds).toBe(1.5)
  })

  it('uses the normal buffer when the engine does not know the saved one', async () => {
    const world = setup({ settings: { ...NOTHING, buffer: 'off' }, bufferSizes: ['tiny', 'short', 'normal', 'long'] })
    await world.player.init()
    await world.player.play()
    expect(world.last.options.bufferSeconds).toBe(0.6)
  })

  it('starts again to switch the buffer off or on, but only if it plays', async () => {
    const world = await playing()
    const first = world.last
    await world.player.setBuffer('off')
    expect(first.closed).toBe(true)
    expect(world.sessions).toHaveLength(2)
    expect(world.last.options.bufferSeconds).toBe(0)
    expect(world.player.state.status).toBe('playing')
    await world.player.setBuffer('tiny')
    expect(world.sessions).toHaveLength(3)
    expect(world.last.options.bufferSeconds).toBe(0.1)

    await world.player.stop()
    await world.player.setBuffer('off')
    expect(world.sessions).toHaveLength(3)
    expect(world.player.state.status).toBe('ready')
  })

  it('obeys whatever comes right after switching the buffer off', async () => {
    const world = await playing({ devices: [MIC, USB, LINE_IN, SPEAKERS] })
    const { player } = world
    const open = () => world.sessions.filter((s) => !s.closed).map((s) => s.options)
    await Promise.all([player.setBuffer('off'), player.setBuffer('short'), player.setBuffer('off')])
    expect(open()).toMatchObject([{ bufferSeconds: 0 }])
    await Promise.all([player.setBuffer('long'), player.selectInput('line')])
    expect(open()).toMatchObject([{ bufferSeconds: 1.5, inputId: 'line' }])
    await Promise.all([player.setBuffer('off'), player.stop()])
    expect(open()).toEqual([])
    expect(player.state.status).toBe('ready')

    // Still starting.
    await Promise.all([player.play(), player.setBuffer('normal')])
    expect(open()).toMatchObject([{ bufferSeconds: 0.6 }])
    expect(player.state.status).toBe('playing')
  })

  it('changes the tone at once, keeps it for the next Play, and remembers what was made by hand', async () => {
    const world = await playing()
    expect(world.last.options.tone).toBe(FLAT)
    const own = FLAT.with(0, 1)
    world.player.setTone(own)
    expect(world.last.tone).toBe(own)
    world.player.setTone(TONE_PRESETS.warm)
    expect(world.player.settings).toMatchObject({ tone: TONE_PRESETS.warm, customTone: own })
    await world.player.stop()
    await world.player.play()
    expect(world.last.options.tone).toBe(TONE_PRESETS.warm)
  })

  it('leaves samples untouched at 100 % volume', async () => {
    const world = await playing()
    expect(world.last.gain).toBe(1)
    world.player.setVolume(50)
    expect(world.last.gain).toBe(0.25)
    world.player.setVolume(100)
    expect(world.last.gain).toBe(1)
    expect(volumeToGain(0)).toBe(0)
  })
})

describe('losing the output', () => {
  it('stops when the chosen output disappears, and keeps it selected', async () => {
    const world = await playing()
    await world.player.selectOutput('pods')
    await world.plug(MIC, USB, SPEAKERS)
    expect(world.last.closed).toBe(true)
    expect(world.player.state).toMatchObject({ status: 'output-lost', outputId: 'pods' })
    expect(world.player.state.outputs.at(-1)).toMatchObject({ id: 'pods', connected: false })

    await world.player.play()
    expect(world.sessions).toHaveLength(1)

    await world.plug(MIC, USB, SPEAKERS, PODS)
    expect(world.sessions).toHaveLength(1)
    await world.player.play()
    expect(world.last.sinkId).toBe('pods')
    expect(world.player.state.status).toBe('playing')
  })

  it('refuses to play through another output when the remembered one is missing', async () => {
    const world = setup({
      devices: [USB, SPEAKERS],
      settings: { ...NOTHING, output: { id: 'pods', label: PODS.label } },
    })
    await world.player.init()
    expect(world.player.state).toMatchObject({ status: 'ready', outputId: 'pods' })
    await world.player.play()
    expect(world.player.state.status).toBe('output-lost')
    expect(world.sessions).toHaveLength(0)
  })

  it('does not move to another output with the same name', async () => {
    const twin = info('audiooutput', 'pods-2', PODS.label)
    const world = await playing({ devices: [USB, SPEAKERS, PODS, twin] })
    await world.player.selectOutput('pods')
    await world.plug(USB, SPEAKERS, twin)
    expect(world.player.state).toMatchObject({ status: 'output-lost', outputId: 'pods' })
    await world.player.play()
    expect(world.sessions).toHaveLength(1)
  })

  it('does not take another output with the same name for the remembered one', async () => {
    const world = setup({
      devices: [USB, SPEAKERS, info('audiooutput', 'pods-2', PODS.label)],
      settings: { ...NOTHING, output: { id: 'pods', label: PODS.label } },
    })
    await world.player.init()
    await world.player.play()
    expect(world.player.state).toMatchObject({ status: 'output-lost', outputId: 'pods' })
    expect(world.sessions).toHaveLength(0)
  })

  it('stops when switching to an output fails', async () => {
    const world = await playing()
    world.last.setOutput = () => Promise.reject(new AudioFailure('output'))
    await world.player.selectOutput('pods')
    expect(world.player.state.status).toBe('output-lost')
    expect(world.last.closed).toBe(true)
  })
})

describe('losing the turntable', () => {
  it('says so, and resumes when it returns', async () => {
    const world = await playing()
    world.devices = [MIC, SPEAKERS, PODS]
    world.last.events.onInputLost()
    await settle()
    expect(world.player.state.status).toBe('input-lost')
    expect(world.sessions[0].closed).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(world.sessions).toHaveLength(1)

    await world.plug(MIC, USB, SPEAKERS, PODS)
    expect(world.sessions).toHaveLength(2)
    expect(world.last.options.inputId).toBe('usb')
    expect(world.player.state.status).toBe('playing')
  })

  it('never switches to another input by itself', async () => {
    const world = await playing()
    await world.plug(MIC, SPEAKERS, PODS)
    expect(world.player.state).toMatchObject({ status: 'input-lost', inputId: null })
    expect(world.sessions).toHaveLength(1)
  })

  it('does not resume after Stop', async () => {
    const world = await playing()
    await world.plug(MIC, SPEAKERS)
    await world.player.stop()
    expect(world.player.state.status).toBe('no-turntable')
    await world.plug(MIC, USB, SPEAKERS)
    expect(world.player.state.status).toBe('ready')
    expect(world.sessions).toHaveLength(1)
  })

  it('counts across the interruption, and from zero after a new Play', async () => {
    const world = await playing()
    const seen: Report[] = []
    world.player.onReport((report) => seen.push(report))
    world.report(withCounts(2, 3))
    await world.plug(MIC, SPEAKERS)
    await world.plug(MIC, USB, SPEAKERS)
    world.report(withCounts(0, 0))
    world.report(withCounts(1, 0))
    expect(seen.at(-1)).toMatchObject({ buffer: { underruns: 3 }, lost: 3 })
    await world.player.stop()
    await world.player.play()
    world.report(withCounts(0, 0))
    expect(seen.at(-1)).toMatchObject({ buffer: { underruns: 0 }, lost: 0 })
  })

  it('treats 5 seconds without any audio as lost', async () => {
    const world = await playing()
    const buffer = { ...REPORT.buffer!, buffering: true }
    for (let i = 0; i < 120; i++) world.report({ buffer })
    expect(world.player.state.status).toBe('playing')
    for (let i = 0; i < 10 && world.player.state.status === 'playing'; i++) world.report({ buffer })
    expect(world.player.state.status).toBe('input-lost')
    await vi.advanceTimersByTimeAsync(1000)
    expect(world.player.state.status).toBe('playing')
  })

  it('tries again when the returned turntable is not ready yet', async () => {
    const world = await playing()
    await world.plug(MIC, SPEAKERS)
    let attempts = 0
    world.open = () =>
      ++attempts < 3 ? Promise.reject(new AudioFailure('input-busy')) : Promise.resolve()
    await world.plug(MIC, USB, SPEAKERS)
    expect(world.player.state.status).toBe('input-lost')
    await vi.advanceTimersByTimeAsync(5000)
    expect(attempts).toBe(3)
    expect(world.player.state.status).toBe('playing')
  })

  it('gives up with an error when it never becomes ready', async () => {
    const world = await playing()
    await world.plug(MIC, SPEAKERS)
    world.open = () => Promise.reject(new AudioFailure('input-busy'))
    await world.plug(MIC, USB, SPEAKERS)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(world.player.state).toMatchObject({ status: 'error', failure: 'input-busy' })
  })
})

describe('playing', () => {
  it('follows the signal: music, quiet, music', async () => {
    const world = await playing()
    const seconds = (level: number, count: number) => {
      for (let t = 0; t < count; t += 0.04) world.report({ left: level, right: level })
    }
    seconds(0.3, 3)
    expect(world.player.state.status).toBe('playing')
    seconds(0.001, 3)
    expect(world.player.state.status).toBe('quiet')
    seconds(0.3, 0.1)
    expect(world.player.state.status).toBe('playing')
  })

  it('looks at the output again when the system default moves to another device', async () => {
    const world = await playing()
    await world.plug(MIC, USB, SPEAKERS, info('audiooutput', 'default', 'Default - MacBook Pro Speakers (Built-in)'))
    world.last.refreshOutput.mockClear()
    await world.plug(MIC, USB, SPEAKERS, PODS, info('audiooutput', 'default', 'Default - AirPods Pro (Bluetooth)'))
    expect(world.last.refreshOutput).toHaveBeenCalledOnce()
    await world.plug(MIC, USB, PODS, info('audiooutput', 'default', 'Default - AirPods Pro (Bluetooth)'))
    expect(world.last.refreshOutput).toHaveBeenCalledOnce()
  })

  it('logs what happened since Play, across an interruption, until the next Play', async () => {
    const world = await playing()
    for (let i = 0; i < 25 * 16; i++) world.report({ left: 0.5, right: 0.4, outputDropouts: 0 })
    world.report({ left: 0.5, right: 0.4, outputDropouts: 1 })
    await world.plug(MIC, SPEAKERS, PODS)
    await world.plug(MIC, USB, SPEAKERS, PODS)
    await world.player.stop()
    const { log } = world.player
    expect(log.events).toEqual([
      '00:00 Playing',
      '00:16 Output dropouts: 1',
      '00:16 Turntable disconnected',
      '00:16 Playing',
      '00:16 Stopped',
    ])
    expect(log.figures()).toMatchObject({ time: '00:16', highest: '-6.0 dB', outputDropouts: '1' })
    await world.player.play()
    expect(world.player.log.events).toEqual(['00:00 Playing'])
    expect(world.player.log.figures().outputDropouts).toBe('–')
  })

  it('warns when the output keeps cutting out, until another one is chosen', async () => {
    const world = await playing()
    for (let total = 0; total <= 3; total++) {
      for (let i = 0; i < 250; i++) world.report({ left: 0.3, right: 0.3, outputDropouts: total })
    }
    expect(world.player.state.outputUnstable).toBe(true)
    await world.player.selectOutput('pods')
    expect(world.player.state.outputUnstable).toBe(false)
  })

  it('stays stopped when Stop is pressed while starting', async () => {
    const world = setup()
    let finish = () => {}
    world.open = () => new Promise((resolve) => (finish = resolve))
    await world.player.init()
    const play = world.player.play()
    expect(world.player.state.status).toBe('starting')
    await world.player.stop()
    finish()
    await play
    expect(world.player.state.status).toBe('ready')
    expect(world.last.closed).toBe(true)
  })

  it('shows why starting failed, and can be started again', async () => {
    const world = setup()
    world.open = () => Promise.reject(new AudioFailure('input-silent'))
    await world.player.init()
    await world.player.play()
    expect(world.player.state).toMatchObject({ status: 'error', failure: 'input-silent' })
    world.open = () => Promise.resolve()
    await world.player.play()
    expect(world.player.state).toMatchObject({ status: 'playing', failure: null })
  })
})
