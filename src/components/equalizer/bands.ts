/** What a turntable delivers and people hear: below is rumble, above hardly anything. */
const LOWEST_HERTZ = 40
const HIGHEST_HERTZ = 16_000
/**
 * Music gets weaker towards the treble. This evens the picture out, so that a cymbal moves its bars
 * as much as a bass moves its own.
 */
const TILT_DB_PER_OCTAVE = 3.5
const TILT_CENTRE_HERTZ = 1000
/** From an empty to a full bar. */
const RANGE_DB = 38
/** The loudest bars fill this much, which leaves room for a sudden hit. */
const FULL = 0.85
/** A full bar never means less than this, or surface noise would dance like music. */
const QUIETEST_REFERENCE_DB = -52
/** How fast the reference follows louder and softer music. */
const REFERENCE_RISE_PER_SECOND = 6
const REFERENCE_FALL_DB_PER_SECOND = 1.5

/** Borders between bands of equal width to the ear; one more than there are bands. */
export function bandEdges(count: number): number[] {
  const ratio = HIGHEST_HERTZ / LOWEST_HERTZ
  return Array.from({ length: count + 1 }, (_, i) => LOWEST_HERTZ * ratio ** (i / count))
}

/** Where a frequency stands in the picture: 0 is the left edge, 1 the right one. */
export const placeOf = (hertz: number) =>
  Math.log(hertz / LOWEST_HERTZ) / Math.log(HIGHEST_HERTZ / LOWEST_HERTZ)

/** Loudest point between two frequencies, in dBFS. Reads between the entries where a band is narrower than one. */
export function loudness(spectrum: Float32Array, hertz: number, from: number, to: number): number {
  const at = (frequency: number) => {
    const position = Math.min(spectrum.length - 1, frequency / hertz)
    const low = Math.floor(position)
    const high = Math.min(spectrum.length - 1, low + 1)
    // Silence is -Infinity, which cannot be mixed.
    const mix = position - low
    return Math.max(-200, spectrum[low]) * (1 - mix) + Math.max(-200, spectrum[high]) * mix
  }
  let loudest = Math.max(at(from), at(to))
  for (let i = Math.ceil(from / hertz); i <= Math.min(spectrum.length - 1, to / hertz); i++) {
    loudest = Math.max(loudest, spectrum[i])
  }
  return loudest + TILT_DB_PER_OCTAVE * Math.log2(Math.sqrt(from * to) / TILT_CENTRE_HERTZ)
}

/** Finds the scale: loud and soft records both use the whole height, but a soft passage stays soft. */
export class Reference {
  private db = QUIETEST_REFERENCE_DB

  /** Takes the loudest band of the moment. */
  follow(loudest: number, seconds: number): void {
    // The first sound after silence sets the scale at once, or every bar would shoot up.
    if (loudest > this.db && this.db === QUIETEST_REFERENCE_DB) this.db = loudest
    else if (loudest > this.db) this.db += (loudest - this.db) * Math.min(1, REFERENCE_RISE_PER_SECOND * seconds)
    else this.db = Math.max(QUIETEST_REFERENCE_DB, loudest, this.db - REFERENCE_FALL_DB_PER_SECOND * seconds)
  }

  /** Height of a bar, 0 to 1. */
  height(db: number): number {
    return Math.min(1, Math.max(0, FULL + (db - this.db) / RANGE_DB))
  }
}

/** Time in which a bar covers most of its way up. */
const RISE_SECONDS = 0.025
/** Heights per second. */
const FALL_PER_SECOND = 1.9
const PEAK_HOLD_SECONDS = 0.45
/** The mark falls faster and faster, like a thing that was let go. */
const PEAK_GRAVITY = 1.6

/** One half of a bar: jumps up, sinks back, and leaves a mark at its peak for a moment. */
export class Bar {
  level = 0
  peak = 0
  private heldFor = 0
  private speed = 0

  move(target: number, seconds: number): void {
    if (target > this.level) this.level += (target - this.level) * (1 - Math.exp(-seconds / RISE_SECONDS))
    else this.level = Math.max(target, this.level - FALL_PER_SECOND * seconds)
    if (this.level >= this.peak) {
      this.peak = this.level
      this.heldFor = 0
      this.speed = 0
      return
    }
    this.heldFor += seconds
    if (this.heldFor < PEAK_HOLD_SECONDS) return
    this.speed += PEAK_GRAVITY * seconds
    this.peak = Math.max(this.level, this.peak - this.speed * seconds)
  }
}
