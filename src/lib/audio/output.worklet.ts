import { REPORTS_PER_SECOND } from './constants'
import { RingBuffer } from './ring-buffer'
import type { OutputOptions, WorkletCommand, WorkletReport } from './types'

// Globals of AudioWorkletGlobalScope, which TypeScript's DOM library leaves out.
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(
  name: string,
  processor: new (options: { processorOptions: OutputOptions }) => AudioWorkletProcessor,
): void

const milliseconds = (frames: number) => (frames / sampleRate) * 1000

/** Measures peaks and reports them; `process` must not allocate, so one object is reused. */
class Meter {
  private readonly port: MessagePort
  private readonly interval = Math.ceil(sampleRate / REPORTS_PER_SECOND)
  private frames = 0
  private readonly buffer: RingBuffer | null
  private readonly report: WorkletReport

  constructor(port: MessagePort, buffer: RingBuffer | null) {
    this.port = port
    this.buffer = buffer
    this.report = {
      left: 0,
      right: 0,
      buffer: buffer && {
        buffering: true,
        fillMs: 0,
        lowestMs: 0,
        highestMs: 0,
        underruns: 0,
        overflows: 0,
        recentres: 0,
      },
    }
  }

  measure(left: Float32Array, right: Float32Array): void {
    const { report, buffer } = this
    for (let i = 0; i < left.length; i++) {
      const l = Math.abs(left[i])
      const r = Math.abs(right[i])
      if (l > report.left) report.left = l
      if (r > report.right) report.right = r
    }
    this.frames += left.length
    if (this.frames < this.interval) return
    if (buffer && report.buffer) {
      report.buffer.buffering = buffer.buffering
      report.buffer.fillMs = milliseconds(buffer.fill)
      report.buffer.lowestMs = milliseconds(buffer.lowestFill)
      report.buffer.highestMs = milliseconds(buffer.highestFill)
      report.buffer.underruns = buffer.underruns
      report.buffer.overflows = buffer.overflows
      report.buffer.recentres = buffer.recentres
      buffer.resetExtremes()
    }
    this.port.postMessage(report)
    this.frames = 0
    report.left = 0
    report.right = 0
  }
}

/** Main path: plays the ring buffer that the capture worker fills. */
class BufferedOutput extends AudioWorkletProcessor {
  private readonly buffer: RingBuffer
  private readonly meter: Meter

  constructor({ processorOptions }: { processorOptions: OutputOptions }) {
    super()
    this.buffer = new RingBuffer(sampleRate, processorOptions.targetSeconds)
    this.meter = new Meter(this.port, this.buffer)
    this.port.onmessage = ({ data }: MessageEvent<WorkletCommand>) => {
      if (data.type === 'connect') {
        data.port.onmessage = (event: MessageEvent<Float32Array>) => this.buffer.write(event.data)
      } else if (data.type === 'hold') {
        this.buffer.hold()
      } else if (data.type === 'release') {
        this.buffer.release()
      } else {
        this.buffer.setTarget(data.seconds)
      }
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const output = outputs[0]
    this.buffer.read(output[0], output[1])
    this.meter.measure(output[0], output[1])
    return true
  }
}

/** Basic mode: passes the browser's own stream through and measures it. */
class PassThrough extends AudioWorkletProcessor {
  private readonly meter = new Meter(this.port, null)

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const input = inputs[0]
    const output = outputs[0]
    if (input.length > 0) {
      output[0].set(input[0])
      output[1].set(input.length > 1 ? input[1] : input[0])
    }
    this.meter.measure(output[0], output[1])
    return true
  }
}

registerProcessor('buffered-output', BufferedOutput)
registerProcessor('pass-through', PassThrough)
