import { GAIN_RAMP_SECONDS, REPORTS_PER_SECOND } from '../../src/lib/audio/constants'
import type { EngineMessage, OutputSettings, OutputState, Way } from '../../src/lib/audio/native-protocol'
import { AudioFailure } from '../../src/lib/audio/failure'
import type { SessionOptions } from '../../src/lib/audio/session'
import { highestBoost, isFlat } from '../../src/lib/audio/tone'
import type { Tone } from '../../src/lib/audio/tone'
import type { SessionInfo } from '../../src/lib/audio/types'
import type { Hardware, ToneSettings } from './addon'
import type { OutputDevice } from './output-device'
import type { OwnVolume } from './own-volume'

/** How long to wait for the first audio. */
const START_TIMEOUT_MS = 8000
/** An output that asks for nothing for this long has stopped working. */
const DEAD_OUTPUT_REPORTS = 5 * REPORTS_PER_SECOND
const PICTURES_PER_SECOND = 30

const wait = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000))

/** Raised bands could push loud music over the limit, so everything goes down by as much. */
export const toneSettings = (tone: Tone, sampleRate: number): ToneSettings =>
  isFlat(tone)
    ? { bands: tone, untouched: 1, filtered: 0 }
    : { bands: tone, untouched: 0, filtered: 10 ** (-highestBoost(tone, sampleRate) / 20) }

export interface SessionTools {
  hardware: Hardware
  device: OutputDevice
  ownVolume: Pick<OwnVolume, 'gain' | 'takeOver'>
  settings: OutputSettings
  visible: boolean
  send: (message: EngineMessage) => void
}

/** Like `Session` in the browser: one press of Play, from the turntable to the output, until `close`. */
export class EngineSession {
  private readonly hardware: Hardware
  private readonly id: number
  private readonly options: SessionOptions
  private readonly send: (message: EngineMessage) => void
  private readonly device: OutputDevice
  private settings: OutputSettings
  /** How it plays right now; null while it does not, or is about to change. */
  private way: Way | null = null
  private mono = false
  /** The output it plays on, and whether that has a volume of its own. */
  private uid = ''
  private hasVolume = false
  private readonly ownVolume: Pick<OwnVolume, 'gain' | 'takeOver'>
  /** What the hardware runs at; 0 until it is open. */
  private rate = 0
  private channels = 0
  private closed = false
  /** Everything that stops or starts a device, one after another. */
  private queue: Promise<void> = Promise.resolve()
  /** The sound is faded out for a change; the volume waits until it is back. */
  private switching = false
  private timers: ReturnType<typeof setInterval>[] = []
  private outputs = 0
  private reportsWithoutOutput = 0
  private info: SessionInfo | null = null
  /** Something changed during a switch, and has to be looked at afterwards. */
  private checkAgain = false
  visible: boolean

  constructor(
    { hardware, device, ownVolume, settings, visible, send }: SessionTools,
    id: number,
    options: SessionOptions,
  ) {
    this.hardware = hardware
    this.device = device
    this.ownVolume = ownVolume
    this.settings = settings
    this.id = id
    this.options = { ...options }
    this.visible = visible
    this.send = send
  }

  async open(): Promise<void> {
    try {
      await this.enqueue(() => this.start())
    } catch (error) {
      this.release()
      await this.device.release()
      throw error
    }
    this.assertOpen()
    this.timers = [
      setInterval(() => this.report(), 1000 / REPORTS_PER_SECOND),
      setInterval(() => this.picture(), 1000 / PICTURES_PER_SECOND),
    ]
    // Something may have changed before there was anything to compare with.
    this.check()
  }

  setGain(gain: number): void {
    this.options.gain = gain
    this.applyVolume()
  }

  /** What the page shows about the output `sinkId`; nothing if this session is not on it yet. */
  outputState(sinkId: string): Pick<OutputState, 'way' | 'gain' | 'mono'> {
    if (this.way === null || sinkId !== this.options.sinkId) return { way: null, gain: null, mono: false }
    return { way: this.way, gain: this.gain(), mono: this.mono }
  }

  /** Changes what can be changed while it plays, with a short silence if needed. */
  setSettings(settings: OutputSettings): void {
    const { way, matchRate, sides } = this.settings
    this.settings = settings
    this.applyVolume()
    const moved = settings.way === 'spatial' && settings.sides !== sides
    if (settings.way === way && settings.matchRate === matchRate && !moved) return
    this.way = null
    this.change(() => this.switchOutput())
  }

  /** Until everything that is on its way has been heard. */
  heard(): Promise<void> {
    return wait(GAIN_RAMP_SECONDS + Math.min(0.5, this.hardware.health()?.outputLatencySeconds ?? 0))
  }

  setTone(tone: Tone): void {
    this.options.tone = tone
    if (this.rate > 0) this.hardware.setTone(toneSettings(tone, this.rate))
  }

  setBuffer(seconds: number): void {
    this.options.bufferSeconds = seconds
    this.hardware.setBuffer(seconds)
  }

  /** Fades out, switches, then fades back in once the buffer is full again. */
  setOutput(sinkId: string): Promise<void> {
    this.options.sinkId = sinkId
    this.way = null
    return this.enqueue(() => this.switchOutput())
  }

  /** Call when devices came, went or changed. */
  check(): void {
    const health = this.hardware.health()
    if (this.closed || !health || !this.info) return
    if (this.switching) {
      this.checkAgain = true
      return
    }
    this.applyVolume()
    if (!health.inputAlive) {
      this.send({ type: 'input-lost', session: this.id })
    } else if (health.inputRate !== this.rate) {
      this.change(() => this.restart())
    } else if (this.wantedOutput() !== health.output || health.outputRate !== this.info.outputRate) {
      // The system has another default output, or this one has changed its rate. If the chosen
      // one is gone, the player says so and stops.
      if (this.options.sinkId === '' || this.hardware.devices().some((d) => d.uid === this.options.sinkId)) {
        this.change(() => this.switchOutput())
      }
    }
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    if (this.rate > 0) await this.fadeOut()
    await this.queue
    this.release()
    await this.device.release()
  }

  private async start(): Promise<void> {
    this.assertOpen()
    const { inputId, bufferSeconds, tone } = this.options
    // It opens at volume 0, so the tone may be made for another rate until the real one is known.
    const { rate, channels } = this.hardware.open({
      input: inputId,
      bufferSeconds,
      tone: toneSettings(tone, 48_000),
    })
    this.rate = rate
    this.channels = channels
    this.hardware.setTone(toneSettings(tone, rate))
    await this.openOutput()
    const end = Date.now() + START_TIMEOUT_MS
    while ((this.hardware.stats()?.inputs ?? 0) === 0) {
      if (Date.now() > end) throw new AudioFailure('input-silent', 'timed out')
      await wait(0.02)
      this.assertOpen()
    }
    // Only now: it may have been changed while waiting.
    this.hardware.setVolume(this.gain())
    this.publish()
  }

  /** The turntable changed its sample rate: everything after it depends on that. */
  private restart(): Promise<void> {
    return this.whileSilent(async () => {
      this.rate = 0
      this.hardware.close()
      await this.start()
    })
  }

  private switchOutput(): Promise<void> {
    return this.whileSilent(async () => {
      this.hardware.closeOutput()
      await this.openOutput()
      this.assertOpen()
      this.hardware.setVolume(this.gain())
      this.publish()
    })
  }

  /** Prepares the output itself, then plays on it. */
  private async openOutput(): Promise<void> {
    this.way = null
    const { way, matchRate, sides } = this.settings
    // Claimed, the default output would no longer be the default, and Needle would follow it away.
    const exclusive = way === 'exclusive' && this.options.sinkId !== ''
    // First, because it may bring another default output back, which is then the one to play on.
    if (!exclusive) await this.device.share()
    this.assertOpen()
    const uid = this.wantedOutput()
    const alone = await this.device.prepare(uid, matchRate ? this.rate : null, exclusive)
    this.assertOpen()
    this.hardware.setOutput(uid, way === 'spatial', sides)
    this.uid = uid
    this.hasVolume = this.hardware.deviceVolume(uid) !== null
    this.mono = this.hardware.health()?.outputMono ?? false
    this.way = way === 'spatial' ? 'spatial' : alone ? 'exclusive' : 'direct'
  }

  private gain(): number {
    const { gain } = this.options
    // An output without a volume of its own leaves it to Needle.
    return this.settings.ownVolume && this.hasVolume ? this.ownVolume.gain(this.uid, gain) : gain
  }

  /** Call also when the volume of the output has changed: it may have got or lost one. */
  applyVolume(): void {
    if (this.rate === 0 || this.switching) return
    const had = this.hasVolume
    this.hasVolume = this.hardware.deviceVolume(this.uid) !== null
    // It may be much louder than Needle was, so it has to go down first.
    if (this.settings.ownVolume && this.hasVolume && !had) void this.ownVolume.takeOver(this.uid, this.options.gain)
    this.hardware.setVolume(this.gain())
  }

  private async whileSilent(change: () => Promise<void>): Promise<void> {
    if (this.closed || this.rate === 0) return
    this.switching = true
    try {
      await this.fadeOut()
      if (this.closed) return
      await change()
    } finally {
      this.switching = false
      this.outputs = 0
      this.reportsWithoutOutput = 0
    }
    if (this.checkAgain) {
      this.checkAgain = false
      this.check()
    }
  }

  /** For changes nobody waits for. */
  private change(task: () => Promise<void>): void {
    this.enqueue(task).catch((error: unknown) => this.fail(error))
  }

  private wantedOutput = () => this.options.sinkId || this.hardware.defaultOutput()

  private publish(): void {
    this.info = {
      mode: 'native',
      inputRate: this.rate,
      contextRate: this.rate,
      outputRate: this.hardware.health()?.outputRate ?? 0,
      channels: this.channels,
      warnings: this.channels === 1 ? ['mono'] : [],
    }
    this.send({ type: 'info', session: this.id, info: this.info })
  }

  private report(): void {
    const stats = this.hardware.stats()
    if (this.closed || this.switching || this.rate === 0 || !stats) return
    const { left, right, buffer, lost, dropouts, outputs } = stats
    this.reportsWithoutOutput = outputs === this.outputs ? this.reportsWithoutOutput + 1 : 0
    this.outputs = outputs
    if (this.reportsWithoutOutput >= DEAD_OUTPUT_REPORTS) {
      this.reportsWithoutOutput = 0
      this.fail(new AudioFailure('output', 'the output stopped working'))
      return
    }
    this.send({ type: 'report', session: this.id, report: { left, right, buffer, lost, outputDropouts: dropouts } })
  }

  private picture(): void {
    if (this.closed || !this.visible || this.rate === 0) return
    const spectrum = this.hardware.spectrum()
    if (spectrum) this.send({ type: 'spectrum', session: this.id, spectrum })
  }

  private fail(error: unknown): void {
    if (this.closed) return
    const { kind, message } = asFailure(error)
    this.send({ type: 'failure', session: this.id, kind, message })
  }

  /** Waits for the ramp, plus the time already-mixed audio needs to be heard. */
  private async fadeOut(): Promise<void> {
    this.hardware.setVolume(0)
    await this.heard()
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const result = this.queue.then(task)
    this.queue = result.catch(() => {})
    return result
  }

  private assertOpen(): void {
    if (this.closed) throw new AudioFailure('unknown', 'stopped while starting')
  }

  private release(): void {
    this.closed = true
    this.timers.forEach(clearInterval)
    this.timers = []
    if (this.rate > 0) this.hardware.close()
    this.rate = 0
    this.way = null
  }
}

/** Errors of the compiled engine bring their kind along. */
export function asFailure(error: unknown): AudioFailure {
  if (error instanceof AudioFailure) return error
  const kind = error instanceof Error && 'kind' in error ? (error.kind as AudioFailure['kind']) : 'unknown'
  return new AudioFailure(kind, error instanceof Error ? error.message : error)
}
