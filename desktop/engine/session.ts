import { GAIN_RAMP_SECONDS, REPORTS_PER_SECOND } from '../../src/lib/audio/constants'
import type { EngineMessage } from '../../src/lib/audio/native-protocol'
import { AudioFailure } from '../../src/lib/audio/failure'
import type { SessionOptions } from '../../src/lib/audio/session'
import { highestBoost, isFlat } from '../../src/lib/audio/tone'
import type { Tone } from '../../src/lib/audio/tone'
import type { SessionInfo } from '../../src/lib/audio/types'
import type { Hardware, ToneSettings } from './addon'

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

/** Like `Session` in the browser: one press of Play, from the turntable to the output, until `close`. */
export class EngineSession {
  private readonly hardware: Hardware
  private readonly id: number
  private readonly options: SessionOptions
  private readonly send: (message: EngineMessage) => void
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

  constructor(hardware: Hardware, id: number, options: SessionOptions, visible: boolean, send: (message: EngineMessage) => void) {
    this.hardware = hardware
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
    if (this.rate > 0 && !this.switching) this.hardware.setVolume(gain)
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
  }

  private async start(): Promise<void> {
    this.assertOpen()
    const { inputId, bufferSeconds, tone } = this.options
    // It opens at volume 0, so the tone may be made for another rate until the real one is known.
    const { rate, channels } = this.hardware.open({
      input: inputId,
      output: this.wantedOutput(),
      bufferSeconds,
      tone: toneSettings(tone, 48_000),
    })
    this.rate = rate
    this.channels = channels
    this.hardware.setTone(toneSettings(tone, rate))
    const end = Date.now() + START_TIMEOUT_MS
    while ((this.hardware.stats()?.inputs ?? 0) === 0) {
      if (Date.now() > end) throw new AudioFailure('input-silent', 'timed out')
      await wait(0.02)
      this.assertOpen()
    }
    // Only now: it may have been changed while waiting.
    this.hardware.setVolume(this.options.gain)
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
    return this.whileSilent(() => {
      this.hardware.setOutput(this.wantedOutput())
      this.hardware.setVolume(this.options.gain)
      this.publish()
    })
  }

  private async whileSilent(change: () => void | Promise<void>): Promise<void> {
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
    await wait(GAIN_RAMP_SECONDS + Math.min(0.5, this.hardware.health()?.outputLatencySeconds ?? 0))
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
  }
}

/** Errors of the compiled engine bring their kind along. */
export function asFailure(error: unknown): AudioFailure {
  if (error instanceof AudioFailure) return error
  const kind = error instanceof Error && 'kind' in error ? (error.kind as AudioFailure['kind']) : 'unknown'
  return new AudioFailure(kind, error instanceof Error ? error.message : error)
}
