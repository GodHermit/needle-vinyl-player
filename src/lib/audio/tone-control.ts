import { GAIN_RAMP_SECONDS } from './constants'
import { BANDS, BAND_Q, highestBoost, isFlat, ramp } from './tone'
import type { Tone } from './tone'

/**
 * Bass to treble, as the user likes it. The sound runs through the filters and past them, and only
 * one of the two is open: a flat tone takes the way past them, so every sample stays as it was.
 */
export class ToneControl {
  readonly output: GainNode
  private readonly context: BaseAudioContext
  private readonly untouched: GainNode
  private readonly filtered: GainNode
  private readonly filters: BiquadFilterNode[]

  constructor(context: BaseAudioContext, source: AudioNode, tone: Tone) {
    this.context = context
    this.output = new GainNode(context)
    this.untouched = new GainNode(context, { gain: isFlat(tone) ? 1 : 0 })
    this.filtered = new GainNode(context, { gain: this.filteredGain(tone) })
    const nyquist = context.sampleRate / 2
    this.filters = BANDS.map(
      (band, i) =>
        new BiquadFilterNode(context, {
          type: 'peaking',
          frequency: Math.min(band, nyquist),
          Q: BAND_Q,
          gain: tone[i],
        }),
    )
    source.connect(this.untouched).connect(this.output)
    this.filters.reduce<AudioNode>((node, filter) => node.connect(filter), source).connect(this.filtered)
    this.filtered.connect(this.output)
  }

  set(tone: Tone): void {
    const { context } = this
    this.filters.forEach(({ gain }, i) => ramp(context, gain, tone[i], GAIN_RAMP_SECONDS))
    ramp(context, this.untouched.gain, isFlat(tone) ? 1 : 0, GAIN_RAMP_SECONDS)
    ramp(context, this.filtered.gain, this.filteredGain(tone), GAIN_RAMP_SECONDS)
  }

  /** Raised bands could push loud music over the limit, so everything goes down by as much. */
  private filteredGain(tone: Tone): number {
    return isFlat(tone) ? 0 : 10 ** (-highestBoost(tone, this.context.sampleRate) / 20)
  }
}
