/** Middle of each band, in equal musical steps from the lowest to the highest that music needs. */
export const BANDS = [55, 100, 180, 330, 600, 1100, 2000, 3600, 6500, 12_000] as const

/** The most a band can be raised or lowered, in dB. */
export const TONE_RANGE_DB = 12

/** Wide enough for neighbours to meet without a gap. */
export const BAND_Q = 1.6

/** How much each band is raised or lowered, in dB; one entry for each of `BANDS`. */
export type Tone = readonly number[]

/** The order is the order on screen. */
export const TONE_PRESETS = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  warm: [3, 3, 3, 2, 1, 0, -1, -2, -2, -3],
  bass: [5, 5, 3, 1, 0, 0, 0, 0, 0, 0],
  voice: [-4, -3, -1, 0, 2, 3, 4, 3, 1, 0],
  bright: [0, 0, 0, 0, 0, 1, 2, 3, 4, 5],
  crackle: [0, 0, 0, 0, 0, 0, 0, -2, -5, -8],
  low: [5, 4, 2, 1, 0, 0, 0, 1, 2, 4],
  // Like a good small speaker: rich upper bass, the middle in front, little at either end.
  author: [-4, 1, 2, 1, 1, 2, 2, 1, 0, -3],
} satisfies Record<string, Tone>

export type TonePreset = keyof typeof TONE_PRESETS

export const FLAT: Tone = TONE_PRESETS.flat

export const sameTone = (a: Tone, b: Tone) => a.every((gain, band) => gain === b[band])

export const isFlat = (tone: Tone) => sameTone(tone, FLAT)

export const presetOf = (tone: Tone): TonePreset | null =>
  (Object.keys(TONE_PRESETS) as TonePreset[]).find((name) => sameTone(TONE_PRESETS[name], tone)) ?? null

/** Reads a saved tone; null if it is damaged. */
export function parseTone(value: unknown): Tone | null {
  const valid =
    Array.isArray(value) &&
    value.length === BANDS.length &&
    value.every((gain) => typeof gain === 'number' && Math.abs(gain) <= TONE_RANGE_DB)
  return valid ? value : null
}

/** What one peaking filter of the browser does to a frequency, in dB (Web Audio specification). */
function bandResponse(band: number, gain: number, frequency: number, sampleRate: number): number {
  if (band >= sampleRate / 2) return 0
  const angle = (hertz: number) => (2 * Math.PI * hertz) / sampleRate
  const a = 10 ** (gain / 40)
  const alpha = Math.sin(angle(band)) / (2 * BAND_Q)
  const w = angle(frequency)
  // |1 ± alpha·x − 2·cos(w0)·z⁻¹ + …|² of numerator and denominator.
  const power = (x: number) => {
    const real = 1 + x - 2 * Math.cos(angle(band)) * Math.cos(w) + (1 - x) * Math.cos(2 * w)
    const imaginary = 2 * Math.cos(angle(band)) * Math.sin(w) - (1 - x) * Math.sin(2 * w)
    return real ** 2 + imaginary ** 2
  }
  return 10 * Math.log10(power(alpha * a) / power(alpha / a))
}

/** What the whole tone does to a frequency, in dB. */
export const toneResponse = (tone: Tone, frequency: number, sampleRate: number): number =>
  BANDS.reduce((sum, band, i) => sum + bandResponse(band, tone[i], frequency, sampleRate), 0)

/** The most the tone raises any audible frequency, in dB. Neighbouring bands add up. */
export function highestBoost(tone: Tone, sampleRate: number): number {
  let highest = 0
  for (let hertz = 20; hertz < Math.min(20_000, sampleRate / 2); hertz *= 1.05) {
    highest = Math.max(highest, toneResponse(tone, hertz, sampleRate))
  }
  return highest
}

/** Moves a parameter without a click, ending exactly on `value`. */
export function ramp(context: BaseAudioContext, param: AudioParam, value: number, seconds: number): void {
  const now = context.currentTime
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  param.linearRampToValueAtTime(value, now + seconds)
}
