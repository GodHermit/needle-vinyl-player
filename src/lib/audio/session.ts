import { CAPTURE_QUEUE_BLOCKS, GAIN_RAMP_SECONDS } from './constants'
import workletUrl from './output.worklet.ts?worker&url'
import { SpectrumTap } from './spectrum'
import type { Spectrum } from './spectrum'
import { ramp } from './tone'
import type { Tone } from './tone'
import { ToneControl } from './tone-control'
import type {
  CaptureWarning,
  OutputOptions,
  Report,
  SessionInfo,
  WorkerCommand,
  WorkerMessage,
  WorkletCommand,
  WorkletReport,
} from './types'

export type FailureKind =
  | 'permission'
  | 'input-missing'
  | 'input-busy'
  | 'input-silent'
  | 'output'
  | 'unknown'

export class AudioFailure extends Error {
  readonly kind: FailureKind

  constructor(kind: FailureKind, cause?: unknown) {
    super(`${kind}${cause === undefined ? '' : `: ${String(cause)}`}`, { cause })
    this.kind = kind
  }
}

export interface SessionOptions {
  inputId: string
  /** '' for the system default. */
  sinkId: string
  /** 0 to 1; 1 leaves the samples untouched. */
  gain: number
  tone: Tone
  /** 0 leaves the ring buffer out. */
  bufferSeconds: number
}

export interface SessionEvents {
  onReport: (report: Report) => void
  onInfo: (info: SessionInfo) => void
  onInputLost: () => void
  onFailure: (failure: AudioFailure) => void
}

/** What the player needs from a session. */
export interface AudioSession {
  open: () => Promise<void>
  setGain: (gain: number) => void
  setTone: (tone: Tone) => void
  /** Between lengths only; to switch the buffer on or off, open another session. */
  setBuffer: (seconds: number) => void
  refreshOutput: () => void
  /** The sound of this moment, for a picture of it; null before it starts. */
  readSpectrum: () => Spectrum | null
  setOutput: (sinkId: string) => Promise<void>
  close: () => Promise<void>
}

/** How long to wait for the first audio, and for the output to start. */
const START_TIMEOUT_MS = 8000

export const canChooseOutput = () =>
  typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype

export const hasDirectCapture = () => typeof MediaStreamTrackProcessor !== 'undefined'

/** Constraints that switch off everything a browser does to make speech clearer. */
export function captureConstraints(deviceId?: string): MediaTrackConstraints {
  const constraints: MediaTrackConstraints = {
    channelCount: { ideal: 2 },
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  }
  if (deviceId !== undefined) constraints.deviceId = { exact: deviceId }
  if (navigator.mediaDevices.getSupportedConstraints().voiceIsolation) {
    constraints.voiceIsolation = false
  }
  return constraints
}

export function captureWarnings(settings: MediaTrackSettings, channels: number): CaptureWarning[] {
  const warnings: CaptureWarning[] = []
  if (settings.echoCancellation) warnings.push('echo-cancellation')
  if (settings.noiseSuppression) warnings.push('noise-suppression')
  if (settings.autoGainControl) warnings.push('auto-gain')
  if (settings.voiceIsolation) warnings.push('voice-isolation')
  if (channels === 1) warnings.push('mono')
  return warnings
}

export function captureFailure(error: unknown): AudioFailure {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return new AudioFailure('permission', error)
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return new AudioFailure('input-missing', error)
  if (name === 'NotReadableError' || name === 'AbortError') return new AudioFailure('input-busy', error)
  return new AudioFailure('unknown', error)
}

const wait = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000))

function withTimeout<T>(promise: Promise<T>, failure: FailureKind): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AudioFailure(failure, 'timed out')), START_TIMEOUT_MS)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

interface Format {
  sampleRate: number
  channels: number
}

/** The audio thread, the tone, the volume and the output: everything that runs at one sample rate. */
interface Output {
  context: AudioContext
  node: AudioWorkletNode
  tone: ToneControl
  gain: GainNode
  tap: SpectrumTap
}

/** One press of Play: from the turntable to the output, until `close`. */
export class Session implements AudioSession {
  private readonly events: SessionEvents
  private readonly inputId: string
  private sinkId: string
  private volume: number
  private tone: Tone
  private bufferSeconds: number

  private stream: MediaStream | null = null
  private worker: Worker | null = null
  private output: Output | null = null
  private info: SessionInfo | null = null
  private lost = 0
  private closed = false
  /** The sound is faded out for an output change; the volume waits until it is back. */
  private switching = false
  /** Output changes run one after another. */
  private queue: Promise<void> = Promise.resolve()

  constructor(options: SessionOptions, events: SessionEvents) {
    this.inputId = options.inputId
    this.sinkId = options.sinkId
    this.volume = options.gain
    this.tone = options.tone
    this.bufferSeconds = options.bufferSeconds
    this.events = events
  }

  async open(): Promise<void> {
    try {
      const stream = await navigator.mediaDevices
        .getUserMedia({ audio: captureConstraints(this.inputId) })
        .catch((error: unknown) => Promise.reject(captureFailure(error)))
      this.stream = stream
      this.assertOpen()
      const track = stream.getAudioTracks()[0]
      track.addEventListener('ended', () => {
        if (!this.closed) this.events.onInputLost()
      })
      if (hasDirectCapture() && this.bufferSeconds > 0) {
        const format = await withTimeout(this.startCapture(track), 'input-silent')
        this.assertOpen()
        await this.enqueue(() => this.connectCapture(format))
      } else {
        await this.enqueue(() => this.connectStream(track))
      }
      this.assertOpen()
    } catch (error) {
      this.closed = true
      this.release()
      throw asFailure(error)
    }
  }

  setGain(gain: number): void {
    this.volume = gain
    if (this.output && !this.switching) fadeTo(this.output, gain)
  }

  setTone(tone: Tone): void {
    this.tone = tone
    this.output?.tone.set(tone)
  }

  /** Has no effect in basic mode, where the browser manages the buffer. */
  setBuffer(seconds: number): void {
    this.bufferSeconds = seconds
    this.command({ type: 'target', seconds })
  }

  /** Fades out, switches, then fades back in once the buffer is full again. */
  setOutput(sinkId: string): Promise<void> {
    this.sinkId = sinkId
    return this.enqueue(async () => {
      const { output } = this
      if (!output || this.closed) return
      this.switching = true
      try {
        await fadeOut(output)
        if (this.closed) return
        this.command({ type: 'hold' })
        await this.applySink(output.context)
      } finally {
        this.switching = false
      }
      if (this.closed) return
      this.command({ type: 'release' })
      fadeTo(output, this.volume)
      this.refreshOutput()
    })
  }

  readSpectrum(): Spectrum | null {
    return this.output && this.output.tap.read()
  }

  /** Call when "System default" has become another device. */
  refreshOutput(): void {
    if (this.info && !this.closed) this.publish({ ...this.info, outputRate: measureOutputRate(this.sinkId) })
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    if (this.output) await fadeOut(this.output)
    this.release()
  }

  /** Hands the raw stream to the worker. Resolves with the format of the first audio. */
  private startCapture(track: MediaStreamTrack): Promise<Format> {
    // Only called after hasDirectCapture().
    const { readable } = new MediaStreamTrackProcessor!({ track, maxBufferSize: CAPTURE_QUEUE_BLOCKS })
    const worker = new Worker(new URL('./capture.worker.ts', import.meta.url), { type: 'module' })
    this.worker = worker
    return new Promise((resolve, reject) => {
      let first = true
      const fail = (reason: unknown) => {
        const failure = new AudioFailure('unknown', reason)
        reject(failure)
        if (!first && !this.closed) this.events.onFailure(failure)
      }
      worker.onerror = (event) => fail(event.message)
      worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
        if (this.closed) return
        if (data.type === 'lost') {
          this.lost = data.total
        } else if (data.type === 'ended') {
          this.events.onInputLost()
        } else if (data.type === 'failed') {
          fail(data.message)
        } else if (first) {
          first = false
          resolve(data)
        } else {
          // The turntable changed its sample rate: rebuild everything after the capture.
          this.enqueue(() => this.connectCapture(data)).catch((error: unknown) => {
            if (!this.closed) this.events.onFailure(asFailure(error))
          })
        }
      }
      this.tellWorker({ type: 'read', readable }, [readable])
    })
  }

  /** Main path: worker → message port → ring buffer, at the turntable's own sample rate. */
  private async connectCapture({ sampleRate, channels }: Format): Promise<void> {
    const output = await this.createOutput('buffered-output', sampleRate)
    const channel = new MessageChannel()
    this.command({ type: 'connect', port: channel.port1 }, [channel.port1])
    this.tellWorker({ type: 'connect', port: channel.port2 }, [channel.port2])
    this.publish(this.describe('full', output, sampleRate, channels))
  }

  /** Basic mode: the browser moves the audio between the two clocks itself. */
  private async connectStream(track: MediaStreamTrack): Promise<void> {
    const { sampleRate, channelCount } = track.getSettings()
    // Firefox refuses a stream whose rate is not the one it uses for the output.
    const output = await this.createOutput('pass-through', hasDirectCapture() ? sampleRate : undefined)
    output.context.createMediaStreamSource(new MediaStream([track])).connect(output.node)
    this.publish(this.describe('basic', output, sampleRate ?? null, channelCount ?? 2))
  }

  private async createOutput(processor: string, sampleRate?: number): Promise<Output> {
    if (this.output) {
      const previous = this.output
      this.output = null
      await fadeOut(previous)
      previous.context.close().catch(() => {})
    }
    // Without our buffer, 'playback' made Chrome click and keep up to 170 ms itself; this keeps about 25 ms.
    const latencyHint = this.bufferSeconds > 0 ? 'playback' : 'interactive'
    const context = new AudioContext({ latencyHint, sampleRate })
    try {
      // Before anything is connected: if the chosen output is gone, nothing may reach another one.
      await this.applySink(context)
      await context.audioWorklet.addModule(workletUrl)
      await withTimeout(context.resume(), 'output')
      this.assertOpen()
    } catch (error) {
      context.close().catch(() => {})
      throw error
    }
    context.addEventListener('error', () => {
      if (!this.closed) this.events.onFailure(new AudioFailure('output', 'the output stopped working'))
    })
    const processorOptions: OutputOptions = { targetSeconds: this.bufferSeconds }
    const node = new AudioWorkletNode(context, processor, { outputChannelCount: [2], processorOptions })
    node.port.onmessage = ({ data }: MessageEvent<WorkletReport>) => {
      if (this.closed) return
      this.events.onReport({
        ...data,
        lost: data.buffer && this.lost,
        outputDropouts: context.playbackStats?.underrunEvents ?? null,
      })
    }
    const gain = new GainNode(context, { gain: 0 })
    const tone = new ToneControl(context, node, this.tone)
    tone.output.connect(gain).connect(context.destination)
    const output = { context, node, tone, gain, tap: new SpectrumTap(context, tone.output) }
    this.output = output
    fadeTo(output, this.volume)
    return output
  }

  private async applySink(context: AudioContext): Promise<void> {
    if (!context.setSinkId) return
    await context.setSinkId(this.sinkId).catch((error: unknown) => {
      throw new AudioFailure('output', error)
    })
  }

  private describe(
    mode: SessionInfo['mode'],
    output: Output,
    inputRate: number | null,
    channels: number,
  ): SessionInfo {
    const settings = this.stream!.getAudioTracks()[0].getSettings()
    return {
      mode,
      inputRate,
      contextRate: output.context.sampleRate,
      outputRate: measureOutputRate(this.sinkId),
      channels,
      warnings: captureWarnings(settings, channels),
    }
  }

  private publish(info: SessionInfo): void {
    this.info = info
    this.events.onInfo(info)
  }

  private command(command: WorkletCommand, transfer: Transferable[] = []): void {
    this.output?.node.port.postMessage(command, transfer)
  }

  private tellWorker(command: WorkerCommand, transfer: Transferable[]): void {
    this.worker?.postMessage(command, transfer)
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
    this.worker?.terminate()
    this.worker = null
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
    this.output?.context.close().catch(() => {})
    this.output = null
  }
}

export function asFailure(error: unknown): AudioFailure {
  return error instanceof AudioFailure ? error : new AudioFailure('unknown', error)
}

/** Ends exactly on `value`, so a gain of 1 really is 1 and leaves the samples alone. */
const fadeTo = ({ context, gain }: Output, value: number) => ramp(context, gain.gain, value, GAIN_RAMP_SECONDS)

/** Waits for the ramp, plus the time already-mixed audio needs to leave the browser. */
async function fadeOut(output: Output): Promise<void> {
  const { context } = output
  if (context.state !== 'running') return
  fadeTo(output, 0)
  await wait(GAIN_RAMP_SECONDS + Math.min(0.5, context.baseLatency + (context.outputLatency || 0)))
}

/** A context created without a sample rate takes the one the browser uses for that output. */
function measureOutputRate(sinkId: string): number {
  const probe = new AudioContext(sinkId === '' ? {} : { sinkId })
  const { sampleRate } = probe
  probe.close().catch(() => {})
  return sampleRate
}
