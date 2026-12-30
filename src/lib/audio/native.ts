import type { DesktopBridge } from '../desktop-bridge'
import { BUFFER_SIZES } from './constants'
import { macAccess } from './desktop'
import type { DeviceInfo } from './devices'
import { AudioFailure } from './failure'
import type { EngineCommand, EngineMessage } from './native-protocol'
import type { PlayerEnvironment } from './player'
import type { AudioSession, SessionEvents, SessionOptions } from './session'
import type { Spectrum } from './spectrum'
import type { Tone } from './tone'

type Answered = Extract<EngineCommand, { call: number }>
/** `Omit` for each member of a union. */
type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/** An audio process that ended sooner than this would probably end again at once. */
const STABLE_MS = 5000

/** The line to the audio process. If that process ends, the next command starts a new one. */
export class EngineLink {
  onDevicesChanged = () => {}
  private readonly connect: () => Promise<MessagePort>
  private port: Promise<MessagePort> | null = null
  private calls = 0
  private readonly waiting = new Map<number, { resolve: (devices: DeviceInfo[]) => void; reject: (error: AudioFailure) => void }>()
  private readonly sessions = new Map<number, NativeSession>()
  private visible = true

  constructor(connect: () => Promise<MessagePort>) {
    this.connect = connect
  }

  add(id: number, session: NativeSession): void {
    this.sessions.set(id, session)
  }

  remove(id: number): void {
    this.sessions.delete(id)
  }

  setVisible(visible: boolean): void {
    this.visible = visible
    if (this.port) this.send({ type: 'visible', visible })
  }

  send(command: EngineCommand): void {
    // A line that cannot be opened is reported to whoever waits for an answer.
    this.open().then(
      (port) => port.postMessage(command),
      () => {},
    )
  }

  async ask(command: Without<Answered, 'call'>): Promise<DeviceInfo[]> {
    const port = await this.open()
    const call = ++this.calls
    return new Promise((resolve, reject) => {
      this.waiting.set(call, { resolve, reject })
      port.postMessage({ ...command, call })
    })
  }

  private open(): Promise<MessagePort> {
    this.port ??= this.connect().then(
      (port) => {
        const since = performance.now()
        port.onmessage = ({ data }: MessageEvent<EngineMessage>) => this.receive(data)
        port.addEventListener('close', () => this.lose(performance.now() - since))
        port.postMessage({ type: 'visible', visible: this.visible } satisfies EngineCommand)
        return port
      },
      (error: unknown) => {
        this.port = null
        throw new AudioFailure('unknown', error)
      },
    )
    return this.port
  }

  private lose(lasted: number): void {
    this.port = null
    const failure = new AudioFailure('unknown', 'the audio process ended')
    const waiting = [...this.waiting.values()]
    this.waiting.clear()
    for (const { reject } of waiting) reject(failure)
    for (const session of [...this.sessions.values()]) {
      session.receive({ type: 'failure', session: 0, kind: failure.kind, message: failure.message })
    }
    // Looking at the devices again starts a new process, which then reports their changes.
    setTimeout(() => this.onDevicesChanged(), lasted > STABLE_MS ? 0 : STABLE_MS)
  }

  private receive(message: EngineMessage): void {
    if (message.type === 'devices-changed') {
      this.onDevicesChanged()
    } else if (message.type === 'result' || message.type === 'error') {
      const waiting = this.waiting.get(message.call)
      this.waiting.delete(message.call)
      if (message.type === 'result') waiting?.resolve(message.devices ?? [])
      else waiting?.reject(new AudioFailure(message.kind, message.message))
    } else {
      this.sessions.get(message.session)?.receive(message)
    }
  }
}

let sessions = 0

/** One press of Play. The work is done in the audio process (desktop/engine/session.ts). */
export class NativeSession implements AudioSession {
  private readonly id = ++sessions
  private readonly link: EngineLink
  private readonly options: SessionOptions
  private readonly events: SessionEvents
  private spectrum: Spectrum | null = null
  private opened = false
  private closed = false

  constructor(link: EngineLink, options: SessionOptions, events: SessionEvents) {
    this.link = link
    this.options = options
    this.events = events
  }

  async open(): Promise<void> {
    this.link.add(this.id, this)
    try {
      await this.link.ask({ type: 'open', session: this.id, options: this.options })
      this.opened = true
    } catch (error) {
      this.closed = true
      this.link.remove(this.id)
      throw error
    }
  }

  setGain(gain: number): void {
    this.link.send({ type: 'gain', session: this.id, gain })
  }

  setTone(tone: Tone): void {
    this.link.send({ type: 'tone', session: this.id, tone })
  }

  setBuffer(seconds: number): void {
    this.link.send({ type: 'buffer', session: this.id, seconds })
  }

  /** The audio process follows the system by itself. */
  refreshOutput(): void {}

  readSpectrum(): Spectrum | null {
    return this.spectrum
  }

  async setOutput(sinkId: string): Promise<void> {
    await this.link.ask({ type: 'output', session: this.id, sinkId })
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.link.remove(this.id)
    // If the process has ended, there is nothing left to close.
    await this.link.ask({ type: 'close', session: this.id }).catch(() => {})
  }

  receive(message: Exclude<EngineMessage, { call: number } | { type: 'devices-changed' }>): void {
    if (this.closed) return
    switch (message.type) {
      case 'info':
        return this.events.onInfo(message.info)
      case 'report':
        return this.events.onReport(message.report)
      case 'spectrum':
        this.spectrum = message.spectrum
        return
      case 'input-lost':
        return this.events.onInputLost()
      case 'failure':
        // Until it is open, `open` itself fails.
        if (this.opened) this.events.onFailure(new AudioFailure(message.kind, message.message))
    }
  }
}

/** The port cannot be handed over by a function of the bridge, only by a message to the window. */
function receivePort(bridge: DesktopBridge): Promise<MessagePort> {
  return new Promise((resolve, reject) => {
    const arrived = ({ source, data, ports }: MessageEvent) => {
      if (source !== window || data !== 'needle-engine') return
      window.removeEventListener('message', arrived)
      resolve(ports[0])
    }
    window.addEventListener('message', arrived)
    bridge.connectEngine().catch((error: unknown) => {
      window.removeEventListener('message', arrived)
      reject(error)
    })
  })
}

/** The Mac app with its own audio engine. */
export function nativeEnvironment(bridge: DesktopBridge): PlayerEnvironment {
  const link = new EngineLink(() => receivePort(bridge))
  document.addEventListener('visibilitychange', () => link.setVisible(!document.hidden))
  return {
    ...macAccess(bridge),
    engine: 'native',
    canChooseOutput: true,
    canSetBuffer: true,
    // Two devices have two clocks, and without the browser nothing else is between them.
    bufferSizes: BUFFER_SIZES.filter((size) => size !== 'off'),
    enumerateDevices: () => link.ask({ type: 'devices' }),
    onDeviceChange: (listener) => (link.onDevicesChanged = listener),
    createSession: (options, events) => new NativeSession(link, options, events),
    now: () => performance.now(),
  }
}
