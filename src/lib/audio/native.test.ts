import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EngineLink, NativeSession } from './native'
import type { EngineCommand, EngineMessage } from './native-protocol'
import type { SessionEvents } from './session'
import { FLAT } from './tone'

const DEVICES = [{ kind: 'audioinput' as const, deviceId: 'usb', label: 'Turntable' }]
const OPTIONS = { inputId: 'usb', sinkId: '', gain: 1, tone: FLAT, bufferSeconds: 0.3 }

/** The page's end of the line, with an audio process that answers at the other one. */
class FakePort extends EventTarget {
  onmessage: ((event: MessageEvent) => void) | null = null
  readonly received: EngineCommand[] = []
  answer: (command: Extract<EngineCommand, { call: number }>) => EngineMessage | null = ({ type, call }) =>
    type === 'devices' ? { type: 'result', call, devices: DEVICES } : { type: 'result', call }

  postMessage(command: EngineCommand): void {
    this.received.push(command)
    const answer = 'call' in command && this.answer(command)
    if (answer) queueMicrotask(() => this.say(answer))
  }
  say = (data: EngineMessage) => this.onmessage?.({ data } as MessageEvent)
  end = () => this.dispatchEvent(new Event('close'))
}

function setup() {
  const ports: FakePort[] = []
  const connect = vi.fn(async () => {
    ports.push(new FakePort())
    return ports.at(-1) as unknown as MessagePort
  })
  const link = new EngineLink(connect)
  const events = {
    onReport: vi.fn(),
    onInfo: vi.fn(),
    onInputLost: vi.fn(),
    onFailure: vi.fn(),
  } satisfies SessionEvents
  return { ports, connect, link, events, session: new NativeSession(link, OPTIONS, events) }
}

beforeEach(() => void vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] }))
afterEach(() => void vi.useRealTimers())

describe('EngineLink', () => {
  it('uses one line for everything, and keeps the order', async () => {
    const { ports, connect, link } = setup()
    link.tell({ type: 'visible', visible: false })
    link.send({ type: 'gain', session: 1, gain: 0.5 })
    expect(await link.ask({ type: 'devices' })).toEqual(DEVICES)
    expect(connect).toHaveBeenCalledTimes(1)
    expect(ports[0].received.map((c) => c.type)).toEqual(['visible', 'gain', 'devices'])
    expect(ports[0].received[0]).toMatchObject({ visible: false })
  })

  it('tells every new process what it has to know', async () => {
    const { ports, link } = setup()
    const settings = { way: 'spatial', sides: true, matchRate: true, ownVolume: false } as const
    link.tell({ type: 'visible', visible: true })
    link.tell({ type: 'settings', settings, sinkId: '', gain: 1 })
    await link.ask({ type: 'devices' })
    link.tell({ type: 'settings', settings, sinkId: 'pods', gain: 0.5 })
    ports[0].end()
    await link.ask({ type: 'devices' })
    expect(ports[1].received).toEqual([
      { type: 'visible', visible: true },
      { type: 'settings', settings, sinkId: 'pods', gain: 0.5 },
      expect.objectContaining({ type: 'devices' }),
    ])
  })

  it('passes on how the output is', async () => {
    const { ports, link } = setup()
    link.onOutputState = vi.fn()
    await link.ask({ type: 'devices' })
    const state = { sinkId: '', rate: 48_000, volume: null, way: null, gain: null, mono: false }
    ports[0].say({ type: 'output-state', state })
    expect(link.onOutputState).toHaveBeenCalledWith(state)
  })

  it('passes on what went wrong', async () => {
    const { ports, link } = setup()
    await link.ask({ type: 'devices' })
    ports[0].answer = ({ call }) => ({ type: 'error', call, kind: 'input-busy', message: 'taken' })
    await expect(link.ask({ type: 'devices' })).rejects.toMatchObject({ kind: 'input-busy' })
  })

  it('starts a new process when the old one has ended', async () => {
    const { ports, connect, link } = setup()
    await link.ask({ type: 'devices' })
    ports[0].answer = () => null
    const lost = expect(link.ask({ type: 'devices' })).rejects.toMatchObject({ kind: 'unknown' })
    await Promise.resolve()
    ports[0].end()
    await lost
    expect(await link.ask({ type: 'devices' })).toEqual(DEVICES)
    expect(connect).toHaveBeenCalledTimes(2)
  })

  it('tries again after a process that could not be started', async () => {
    const { connect, link } = setup()
    connect.mockRejectedValueOnce(new Error('no process'))
    await expect(link.ask({ type: 'devices' })).rejects.toMatchObject({ kind: 'unknown' })
    expect(await link.ask({ type: 'devices' })).toEqual(DEVICES)
  })

  it('looks at the devices again after a loss, but not at once after a short life', async () => {
    const { ports, link } = setup()
    link.onDevicesChanged = vi.fn()
    await link.ask({ type: 'devices' })
    ports[0].say({ type: 'devices-changed' })
    expect(link.onDevicesChanged).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    ports[0].end()
    vi.advanceTimersByTime(4000)
    expect(link.onDevicesChanged).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    expect(link.onDevicesChanged).toHaveBeenCalledTimes(2)

    await link.ask({ type: 'devices' })
    vi.advanceTimersByTime(10_000)
    ports[1].end()
    vi.advanceTimersByTime(0)
    expect(link.onDevicesChanged).toHaveBeenCalledTimes(3)
  })
})

describe('NativeSession', () => {
  it('hears about its own sound only, until it is closed', async () => {
    const { ports, link, session, events } = setup()
    await session.open()
    const id = (ports[0].received.at(-1) as { session: number }).session
    const report = { left: 1, right: 1, buffer: null, lost: 0, outputDropouts: 0 }
    ports[0].say({ type: 'report', session: id + 1, report })
    expect(events.onReport).not.toHaveBeenCalled()
    ports[0].say({ type: 'report', session: id, report })
    expect(events.onReport).toHaveBeenCalledExactlyOnceWith(report)

    const spectrum = { left: new Float32Array(1), right: new Float32Array(1), hertz: 1 }
    ports[0].say({ type: 'spectrum', session: id, spectrum })
    expect(session.readSpectrum()).toBe(spectrum)

    await session.close()
    ports[0].say({ type: 'input-lost', session: id })
    expect(events.onInputLost).not.toHaveBeenCalled()
    expect(link).toBeDefined()
  })

  it('fails when the process ends, once', async () => {
    const { ports, session, events } = setup()
    await session.open()
    ports[0].end()
    expect(events.onFailure).toHaveBeenCalledTimes(1)
    expect(events.onFailure.mock.calls[0][0]).toMatchObject({ kind: 'unknown' })
    await session.close()
  })

  it('fails to open, instead of reporting a failure, when the process ends before', async () => {
    const { ports, link, session, events } = setup()
    await link.ask({ type: 'devices' })
    ports[0].answer = () => null
    const opening = expect(session.open()).rejects.toMatchObject({ kind: 'unknown' })
    await Promise.resolve()
    ports[0].end()
    await opening
    expect(events.onFailure).not.toHaveBeenCalled()
  })
})
