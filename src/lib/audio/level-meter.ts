export const METER_FLOOR = -48
export const METER_STEP = 3
/** One lamp per 3 dB, from -48 to 0 dBFS. */
export const METER_LAMPS = -METER_FLOOR / METER_STEP + 1

const FALL_DB_PER_SECOND = 24
const PEAK_HOLD_SECONDS = 1.5
const CLIP_HOLD_SECONDS = 3
/** Full scale of 16-bit audio, which is what USB turntables send. */
const CLIP_PEAK = 32767 / 32768
/** Light of the lamp that marks the held peak. */
const HELD_GLOW = 0.6

export const toDb = (peak: number) => (peak > 0 ? 20 * Math.log10(peak) : Number.NEGATIVE_INFINITY)

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** One channel of the level display: rises at once, falls slowly, holds peaks and clipping. */
export class LevelMeter {
  /** dBFS shown by the lamps, and the held peak. */
  level = Number.NEGATIVE_INFINITY
  peak = Number.NEGATIVE_INFINITY
  private heldFor = 0
  private clippedAgo = Number.POSITIVE_INFINITY

  get clipping(): boolean {
    return this.clippedAgo < CLIP_HOLD_SECONDS
  }

  update(peak: number, seconds: number): void {
    const db = toDb(peak)
    const fall = FALL_DB_PER_SECOND * seconds
    this.level = Math.max(db, this.level - fall)
    this.heldFor += seconds
    if (db >= this.peak) {
      this.peak = db
      this.heldFor = 0
    } else if (this.heldFor > PEAK_HOLD_SECONDS) {
      this.peak = Math.max(this.level, this.peak - fall)
    }
    this.clippedAgo = peak >= CLIP_PEAK ? 0 : this.clippedAgo + seconds
  }

  /** Light of one lamp, 0 to 1: the topmost lamp glows in proportion to how far the level reaches. */
  glow(lamp: number): number {
    const top = METER_FLOOR + lamp * METER_STEP
    const lit = clamp((this.level - top) / METER_STEP + 1)
    const holdsPeak = this.peak > top - METER_STEP && this.peak <= top
    return holdsPeak ? Math.max(lit, HELD_GLOW) : lit
  }
}
