import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineMessage, OutputSettings } from '../../src/lib/audio/native-protocol'
import { FLAT, TONE_PRESETS } from '../../src/lib/audio/tone'
import type { Hardware, HardwareDevice, Health, Stats } from '../engine/addon'
import { listDevices } from '../engine/devices'
import { OutputDevice } from '../engine/output-device'
import type { Notes } from '../engine/output-device'
import { EngineSession, toneSettings } from '../engine/session'

const SPEAKERS: HardwareDevice = { uid: 'speakers', name: 'MacBook Pro Speakers', transport: 'bltn', input: false, output: true }
const PODS: HardwareDevice = { uid: 'pods', name: 'AirPods Pro', transport: 'blue', input: false, output: true }
const TURNTABLE: HardwareDevice = { uid: 'usb', name: 'USB AUDIO  CODEC', transport: 'usb ', input: true, output: false }

function fakeHardware() {
  const world = {
    devices: [TURNTABLE, SPEAKERS, PODS],
    defaultOutput: 'speakers',
    inputRate: 44_100,
    rates: { speakers: 48_000, pods: 48_000 } as Record<string, number>,
    volumes: {} as Record<string, number>,
    claimed: '',
    mayClaim: true,
    /** What was written down about the rates. */
    notes: { rates: {}, defaultOutput: null } as Notes,
    /** What the output could not do about the volume. */
    rest: 1,
    mono: false,
    inputAlive: true,
    /** Each device calls as long as it works. */
    inputRuns: true,
    outputRuns: true,
    open: null as null | { input: string; output: string },
    volume: 0,
    /** Everything that was done, in order. */
    done: [] as string[],
  }
  let calls = 0
  const hardware: Hardware = {
    devices: () => world.devices,
    defaultOutput: () => world.defaultOutput,
    onChange: () => {},
    open: ({ input }) => {
      if (world.open) throw new Error('opened twice')
      world.open = { input, output: '' }
      world.volume = 0
      world.done.push(`open ${input}`)
      return { rate: world.inputRate, channels: 2 }
    },
    close: () => {
      world.open = null
      world.done.push('close')
    },
    closeOutput: () => void (world.open!.output = ''),
    setOutput: (uid, spatial, sides) => {
      if (world.open!.output) throw new Error('two outputs')
      if (!world.devices.some((d) => d.uid === uid)) throw Object.assign(new Error('gone'), { kind: 'output' })
      world.done.push(`${spatial ? (sides ? 'sides' : 'spatial') : 'output'} ${uid} at volume ${world.volume}`)
      world.open!.output = uid
    },
    setVolume: (gain) => (world.volume = gain),
    setTone: vi.fn(),
    setBuffer: vi.fn(),
    stats: () => {
      calls++
      return {
        left: 0.5, right: 0.25, lost: 0, dropouts: 0,
        buffer: { buffering: false, fillMs: 300, lowestMs: 290, highestMs: 310, underruns: 0, overflows: 0, recentres: 0 },
        inputs: world.inputRuns ? calls : 0,
        outputs: world.outputRuns ? calls : 0,
      } satisfies Stats
    },
    spectrum: () => ({ left: new Float32Array(1), right: new Float32Array(1), hertz: 1 }),
    health: () =>
      world.open &&
      ({
        inputAlive: world.inputAlive, inputRate: world.inputRate,
        output: world.open.output, outputRate: world.rates[world.open.output] ?? 0, outputLatencySeconds: 0.1, outputMono: world.mono,
      } satisfies Health),
    claim: (uid, exclusive) => {
      if (exclusive && !world.mayClaim) return false
      if (world.open?.output) throw new Error('claimed while it plays')
      world.claimed = exclusive ? uid : ''
      // As macOS does.
      if (exclusive && world.defaultOutput === uid) world.defaultOutput = 'speakers'
      world.done.push(`${exclusive ? 'claim' : 'give back'} ${uid}`)
      return exclusive
    },
    sampleRate: (uid) => world.rates[uid] ?? 0,
    canRunAt: (_uid, rate) => rate <= 48_000,
    setSampleRate: (uid, rate) => {
      world.rates[uid] = rate
      world.done.push(`${uid} at ${rate} Hz`)
    },
    setDefaultOutput: (uid) => {
      // Not at once.
      setTimeout(() => (world.defaultOutput = uid), 100)
    },
    deviceVolume: (uid) => world.volumes[uid] ?? null,
    setDeviceVolume: (uid, volume) => (world.volumes[uid] = volume),
    volumeChangedBy: (uid) => world.volumes[uid],
    decibelsBetween: () => 0,
  }
  return { world, hardware }
}

const PLAIN: OutputSettings = { way: 'direct', sides: false, matchRate: false, ownVolume: false }

function setup({ sinkId = '', visible = true, settings = PLAIN } = {}) {
  const { world, hardware } = fakeHardware()
  const device = new OutputDevice(hardware, { read: () => world.notes, write: (notes) => (world.notes = notes) })
  const sent: EngineMessage[] = []
  const options = { inputId: 'usb', sinkId, gain: 0.8, tone: FLAT, bufferSeconds: 0.3 }
  const ownVolume = { gain: () => world.rest, takeOver: vi.fn(async () => {}) }
  const session = new EngineSession(
    { hardware, device, ownVolume, settings, visible, send: (message) => sent.push(message) },
    7,
    options,
  )
  const of = <T extends EngineMessage['type']>(type: T) => sent.filter((m): m is Extract<EngineMessage, { type: T }> => m.type === type)
  return { world, hardware, session, ownVolume, sent, of }
}

/** What a start on the speakers does. */
const STARTED = ['open usb', 'output speakers at volume 0']

const way = (session: EngineSession, sinkId = 'pods') => session.outputState(sinkId).way

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

async function playing(options?: Parameters<typeof setup>[0]) {
  const all = setup(options)
  await all.session.open()
  return all
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('EngineSession', () => {
  it('plays from the turntable to the default output and reports', async () => {
    const { world, of } = await playing()
    expect(world.done).toEqual(STARTED)
    expect(world.volume).toBe(0.8)
    expect(of('info')).toEqual([
      { type: 'info', session: 7, info: { mode: 'native', inputRate: 44_100, contextRate: 44_100, outputRate: 48_000, channels: 2, warnings: [] } },
    ])
    await pass(1000)
    expect(of('report')).toHaveLength(25)
    expect(of('report')[0].report).toMatchObject({ left: 0.5, right: 0.25, outputDropouts: 0 })
    expect(of('spectrum').length).toBeGreaterThan(25)
  })

  it('makes no picture while nobody can see it', async () => {
    const { session, of } = await playing({ visible: false })
    await pass(1000)
    expect(of('spectrum')).toHaveLength(0)
    session.visible = true
    await pass(100)
    expect(of('spectrum').length).toBeGreaterThan(0)
  })

  it('goes silent before it changes the output, and keeps a volume set meanwhile', async () => {
    const { world, session, of } = await playing()
    const changed = session.setOutput('pods')
    await pass(50)
    session.setGain(0.4)
    expect(world.volume).toBe(0)
    await pass(200)
    await changed
    expect(world.done).toEqual([...STARTED, 'output pods at volume 0'])
    expect(world.volume).toBe(0.4)
    expect(of('info')).toHaveLength(2)
  })

  it('follows the default output of the system, but only if none was chosen', async () => {
    const following = await playing()
    const fixed = await playing({ sinkId: 'speakers' })
    for (const { world, session } of [following, fixed]) {
      world.defaultOutput = 'pods'
      session.check()
    }
    await pass(500)
    expect(following.world.open?.output).toBe('pods')
    expect(fixed.world.done).toEqual(STARTED)
  })

  it('never goes to another output when the chosen one is gone', async () => {
    const { world, session, of } = await playing({ sinkId: 'pods' })
    world.devices = [TURNTABLE, SPEAKERS]
    session.check()
    await pass(500)
    expect(world.done).toEqual(['open usb', 'output pods at volume 0'])
    await expect(Promise.all([session.setOutput('nothing'), pass(500)])).rejects.toMatchObject({ kind: 'output' })
    expect(of('failure')).toEqual([])
  })

  it('looks again when something changed while it started over', async () => {
    const { world, session } = await playing()
    world.inputRate = 48_000
    world.inputRuns = false
    session.check()
    await pass(500)
    expect(world.done).toEqual([...STARTED, 'close', ...STARTED])
    world.defaultOutput = 'pods'
    session.check()
    world.inputRuns = true
    await pass(1000)
    expect(world.open?.output).toBe('pods')
  })

  it('starts over when the turntable changes its sample rate', async () => {
    const { world, session, hardware, of } = await playing()
    session.setTone(TONE_PRESETS.bass)
    world.inputRate = 48_000
    session.check()
    await pass(50)
    session.setGain(0.4)
    await pass(1000)
    expect(world.done).toEqual([...STARTED, 'close', ...STARTED])
    expect(world.volume).toBe(0.4)
    expect(hardware.setTone).toHaveBeenLastCalledWith(toneSettings(TONE_PRESETS.bass, 48_000))
    expect(of('info').at(-1)?.info).toMatchObject({ inputRate: 48_000, contextRate: 48_000 })
  })

  it('uses the volume that was set while it started over', async () => {
    const { world, session } = await playing()
    world.inputRate = 48_000
    world.inputRuns = false
    session.check()
    await pass(500)
    session.setGain(0.4)
    world.inputRuns = true
    await pass(100)
    expect(world.volume).toBe(0.4)
  })

  it('follows a default output that changed while it started', async () => {
    const { world, session } = setup()
    world.inputRuns = false
    const opened = session.open()
    await pass(500)
    world.defaultOutput = 'pods'
    session.check()
    world.inputRuns = true
    await pass(1000)
    await opened
    expect(world.open?.output).toBe('pods')
  })

  it('says when the turntable is gone', async () => {
    const { world, session, of } = await playing()
    world.inputAlive = false
    session.check()
    expect(of('input-lost')).toHaveLength(1)
  })

  it('says when the output has stopped working', async () => {
    const { world, of } = await playing()
    world.outputRuns = false
    await pass(4500)
    expect(of('failure')).toEqual([])
    await pass(1000)
    expect(of('failure')).toMatchObject([{ kind: 'output' }])
  })

  it('gives up when the turntable sends nothing', async () => {
    const { world, session } = setup()
    world.inputRuns = false
    await expect(Promise.all([session.open(), pass(9000)])).rejects.toMatchObject({ kind: 'input-silent' })
    expect(world.open).toBeNull()
  })

  it('can be closed at any time', async () => {
    const starting = setup()
    starting.world.inputRuns = false
    const opening = expect(starting.session.open()).rejects.toMatchObject({ kind: 'unknown' })
    await pass(50)
    await Promise.all([starting.session.close(), pass(500)])
    await opening
    expect(starting.world.open).toBeNull()

    const early = setup()
    await early.session.close()
    await expect(early.session.open()).rejects.toMatchObject({ kind: 'unknown' })
    expect(early.world.done).toEqual([])

    const switching = await playing()
    const changed = switching.session.setOutput('pods')
    await pass(50)
    await Promise.all([switching.session.close(), pass(500)])
    await changed
    expect(switching.world.done).toEqual([...STARTED, 'close'])
    const { length } = switching.sent
    await pass(1000)
    expect(switching.sent).toHaveLength(length)
  })
})

describe('EngineSession on an output of its own', () => {
  const change = async ({ session }: ReturnType<typeof setup>, settings: Partial<OutputSettings>) => {
    session.setSettings({ ...PLAIN, ...settings })
    expect(way(session)).toBeNull()
    await pass(1500)
  }

  it('changes the way while it plays, in silence', async () => {
    const all = await playing({ sinkId: 'pods' })
    const { world, session } = all
    expect(way(session)).toBe('direct')
    await change(all, { way: 'spatial' })
    expect(way(session)).toBe('spatial')
    await change(all, { way: 'exclusive' })
    expect(way(session)).toBe('exclusive')
    expect(world.claimed).toBe('pods')
    expect(world.volume).toBe(0.8)
    await change(all, { way: 'direct' })
    expect(way(session)).toBe('direct')
    expect(world.done).toEqual([
      'open usb',
      'output pods at volume 0',
      'spatial pods at volume 0',
      'claim pods',
      'output pods at volume 0',
      'give back pods',
      'output pods at volume 0',
    ])
  })

  it('moves left and right to the sides, but only with Spatial Audio', async () => {
    const all = await playing({ settings: { ...PLAIN, way: 'spatial' } })
    await change(all, { way: 'spatial', sides: true })
    await change(all, { way: 'direct', sides: true })
    all.session.setSettings({ ...PLAIN, sides: false })
    await pass(1500)
    expect(all.world.done).toEqual(['open usb', ...['spatial', 'sides', 'output'].map((how) => `${how} speakers at volume 0`)])
  })

  it('never takes the default output of the system for itself', async () => {
    const { world, session } = await playing({ settings: { ...PLAIN, way: 'exclusive' } })
    expect(way(session, '')).toBe('direct')
    expect(world.done).toEqual(STARTED)
  })

  it('plays directly when the output cannot be taken', async () => {
    const all = setup({ sinkId: 'pods', settings: { ...PLAIN, way: 'exclusive' } })
    all.world.mayClaim = false
    await all.session.open()
    expect(way(all.session)).toBe('direct')
    expect(all.world.open?.output).toBe('pods')
  })

  it('goes straight back to the default output it had moved away', async () => {
    const { world, session } = setup({ sinkId: 'pods', settings: { ...PLAIN, way: 'exclusive' } })
    world.defaultOutput = 'pods'
    await session.open()
    expect(world.defaultOutput).toBe('speakers')
    await Promise.all([session.setOutput(''), pass(1500)])
    // Never through the speakers, not even for a moment.
    expect(world.done).toEqual(['open usb', 'claim pods', 'output pods at volume 0', 'give back pods', 'output pods at volume 0'])
    expect(world.defaultOutput).toBe('pods')
  })

  it('tells about an output only once it plays there', async () => {
    const { session, world } = await playing({ sinkId: 'pods' })
    expect(session.outputState('pods')).toEqual({ way: 'direct', gain: 0.8, mono: false })
    expect(session.outputState('speakers')).toEqual({ way: null, gain: null, mono: false })
    world.mono = true
    const changed = session.setOutput('speakers')
    expect(way(session, 'speakers')).toBeNull()
    await Promise.all([changed, pass(1500)])
    expect(session.outputState('speakers')).toEqual({ way: 'direct', gain: 0.8, mono: true })
  })

  it('goes by the volume of the output it plays on, not of the next one', async () => {
    const { world, session } = await playing({ settings: { ...PLAIN, ownVolume: true } })
    world.volumes = { pods: 0.5 }
    world.defaultOutput = 'pods'
    // Before `check` has noticed.
    session.setGain(0.1)
    expect(world.volume).toBe(0.1)
  })

  it('gives an output back when another one is chosen, and at the end', async () => {
    const { world, session } = await playing({ sinkId: 'pods', settings: { ...PLAIN, way: 'exclusive' } })
    await Promise.all([session.setOutput('speakers'), pass(1500)])
    expect(world.claimed).toBe('speakers')
    await Promise.all([session.close(), pass(1500)])
    expect(world.claimed).toBe('')
    expect(way(session, 'speakers')).toBeNull()
  })

  it('runs the output at the rate of the turntable, and puts it back', async () => {
    const all = await playing({ settings: { ...PLAIN, matchRate: true } })
    const { world, session, of } = all
    expect(world.rates.speakers).toBe(44_100)
    expect(of('info').at(-1)?.info).toMatchObject({ inputRate: 44_100, outputRate: 44_100 })
    await change(all, { matchRate: false })
    expect(world.rates.speakers).toBe(48_000)
    expect(of('info').at(-1)?.info.outputRate).toBe(48_000)
    await change(all, { matchRate: true })
    await Promise.all([session.close(), pass(1500)])
    expect(world.rates.speakers).toBe(48_000)
    expect(world.notes.rates).toEqual({})
  })

  it('does not fight with somebody else about the rate', async () => {
    const { world, session, of } = await playing({ settings: { ...PLAIN, matchRate: true } })
    world.rates.speakers = 96_000
    session.check()
    await pass(1500)
    expect(world.rates.speakers).toBe(96_000)
    expect(of('info').at(-1)?.info.outputRate).toBe(96_000)
    await Promise.all([session.close(), pass(1500)])
    expect(world.rates.speakers).toBe(96_000)
  })

  it('puts the rate back when the start fails', async () => {
    const { world, session } = setup({ settings: { ...PLAIN, matchRate: true } })
    world.inputRuns = false
    await expect(Promise.all([session.open(), pass(9000)])).rejects.toMatchObject({ kind: 'input-silent' })
    expect(world.rates.speakers).toBe(48_000)
  })

  it('stays at full level while the output has the volume, if it has one', async () => {
    const all = await playing()
    const { world, session } = all
    world.volumes = { pods: 0.5 }
    session.setSettings({ ...PLAIN, ownVolume: true })
    expect(world.volume).toBe(0.8)
    await Promise.all([session.setOutput('pods'), pass(500)])
    expect(world.volume).toBe(1)
    session.setGain(0.3)
    expect(world.volume).toBe(1)
    // It loses its volume, and gets one again that does not go down far enough.
    world.volumes = {}
    session.applyVolume()
    expect(world.volume).toBe(0.3)
    expect(all.ownVolume.takeOver).not.toHaveBeenCalled()
    Object.assign(world, { volumes: { pods: 0.5 }, rest: 0.4 })
    session.applyVolume()
    expect(all.ownVolume.takeOver).toHaveBeenCalledWith('pods', 0.3)
    expect(world.volume).toBe(0.4)
    session.setSettings(PLAIN)
    expect(world.volume).toBe(0.3)
  })
})

describe('listDevices', () => {
  it('names the devices as Chrome does', () => {
    expect(listDevices(fakeHardware().hardware)).toEqual([
      { kind: 'audiooutput', deviceId: 'default', label: 'Default - MacBook Pro Speakers (Built-in)' },
      { kind: 'audioinput', deviceId: 'usb', label: 'USB AUDIO  CODEC' },
      { kind: 'audiooutput', deviceId: 'speakers', label: 'MacBook Pro Speakers (Built-in)' },
      { kind: 'audiooutput', deviceId: 'pods', label: 'AirPods Pro (Bluetooth)' },
    ])
  })
})
