import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineMessage } from '../../src/lib/audio/native-protocol'
import { FLAT, TONE_PRESETS } from '../../src/lib/audio/tone'
import type { Hardware, HardwareDevice, Health, Stats } from '../engine/addon'
import { listDevices } from '../engine/devices'
import { EngineSession, toneSettings } from '../engine/session'

const SPEAKERS: HardwareDevice = { uid: 'speakers', name: 'MacBook Pro Speakers', transport: 'bltn', input: false, output: true }
const PODS: HardwareDevice = { uid: 'pods', name: 'AirPods Pro', transport: 'blue', input: false, output: true }
const TURNTABLE: HardwareDevice = { uid: 'usb', name: 'USB AUDIO  CODEC', transport: 'usb ', input: true, output: false }

function fakeHardware() {
  const world = {
    devices: [TURNTABLE, SPEAKERS, PODS],
    defaultOutput: 'speakers',
    inputRate: 44_100,
    outputRate: 48_000,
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
    open: ({ input, output }) => {
      if (world.open) throw new Error('opened twice')
      world.open = { input, output }
      world.volume = 0
      world.done.push(`open ${input} > ${output}`)
      return { rate: world.inputRate, channels: 2 }
    },
    close: () => {
      world.open = null
      world.done.push('close')
    },
    setOutput: (uid) => {
      if (!world.devices.some((d) => d.uid === uid)) throw Object.assign(new Error('gone'), { kind: 'output' })
      world.done.push(`output ${uid} at volume ${world.volume}`)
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
        output: world.open.output, outputRate: world.outputRate, outputLatencySeconds: 0.1,
      } satisfies Health),
  }
  return { world, hardware }
}

function setup({ sinkId = '', visible = true } = {}) {
  const { world, hardware } = fakeHardware()
  const sent: EngineMessage[] = []
  const options = { inputId: 'usb', sinkId, gain: 0.8, tone: FLAT, bufferSeconds: 0.3 }
  const session = new EngineSession(hardware, 7, options, visible, (message) => sent.push(message))
  const of = <T extends EngineMessage['type']>(type: T) => sent.filter((m): m is Extract<EngineMessage, { type: T }> => m.type === type)
  return { world, hardware, session, sent, of }
}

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
    expect(world.done).toEqual(['open usb > speakers'])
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
    expect(world.done).toEqual(['open usb > speakers', 'output pods at volume 0'])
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
    expect(fixed.world.done).toEqual(['open usb > speakers'])
  })

  it('never goes to another output when the chosen one is gone', async () => {
    const { world, session, of } = await playing({ sinkId: 'pods' })
    world.devices = [TURNTABLE, SPEAKERS]
    session.check()
    await pass(500)
    expect(world.done).toEqual(['open usb > pods'])
    await expect(Promise.all([session.setOutput('nothing'), pass(500)])).rejects.toMatchObject({ kind: 'output' })
    expect(of('failure')).toEqual([])
  })

  it('looks again when something changed while it started over', async () => {
    const { world, session } = await playing()
    world.inputRate = 48_000
    world.inputRuns = false
    session.check()
    await pass(500)
    expect(world.done).toEqual(['open usb > speakers', 'close', 'open usb > speakers'])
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
    expect(world.done).toEqual(['open usb > speakers', 'close', 'open usb > speakers'])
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
    expect(switching.world.done).toEqual(['open usb > speakers', 'close'])
    const { length } = switching.sent
    await pass(1000)
    expect(switching.sent).toHaveLength(length)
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
