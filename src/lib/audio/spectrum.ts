/** Long enough to tell bass notes apart, short enough (85 ms at 48 kHz) to follow a beat. */
const FFT_SIZE = 4096
/** The most the picture is held back; no output is later than this. */
const MAX_DELAY_SECONDS = 1

export interface Spectrum {
  /** Loudness of each frequency in dBFS, -Infinity for silence. Reused by the next reading. */
  left: Float32Array<ArrayBuffer>
  right: Float32Array<ArrayBuffer>
  /** Width of one entry. */
  hertz: number
}

/**
 * Looks at the sound on a side branch that leads nowhere, so that what is heard stays untouched.
 * It looks later by what the output needs to play the sound: up to a third of a second over
 * Bluetooth, which would be easy to see.
 */
export class SpectrumTap {
  private readonly context: AudioContext
  private readonly delay: DelayNode
  private readonly analysers: [left: AnalyserNode, right: AnalyserNode]
  private readonly spectrum: Spectrum

  constructor(context: AudioContext, source: AudioNode) {
    this.context = context
    this.delay = new DelayNode(context, { maxDelayTime: MAX_DELAY_SECONDS, channelCount: 2 })
    const splitter = new ChannelSplitterNode(context, { numberOfOutputs: 2 })
    source.connect(this.delay).connect(splitter)
    const analyser = (channel: number) => {
      const node = new AnalyserNode(context, { fftSize: FFT_SIZE, smoothingTimeConstant: 0 })
      splitter.connect(node, channel)
      return node
    }
    this.analysers = [analyser(0), analyser(1)]
    this.spectrum = {
      left: new Float32Array(FFT_SIZE / 2),
      right: new Float32Array(FFT_SIZE / 2),
      hertz: context.sampleRate / FFT_SIZE,
    }
  }

  read(): Spectrum {
    const latency = Math.min(MAX_DELAY_SECONDS, this.context.outputLatency || 0)
    // The browser's figure trembles; small changes are not worth a jump.
    if (Math.abs(latency - this.delay.delayTime.value) > 0.02) this.delay.delayTime.value = latency
    this.analysers[0].getFloatFrequencyData(this.spectrum.left)
    this.analysers[1].getFloatFrequencyData(this.spectrum.right)
    return this.spectrum
  }
}
