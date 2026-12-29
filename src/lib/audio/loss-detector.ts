/** Blocks in a row that must agree before a gap counts as real. */
const CONFIRM_BLOCKS = 5
/** Share of the remaining offset absorbed per block: follows clock drift, ignores jitter. */
const FOLLOW = 0.01

/**
 * Finds blocks the browser dropped before we could read them, from the capture timestamps.
 * A dropped block shifts every later timestamp; jitter moves only a few of them. So a shift
 * counts only once it has lasted several blocks.
 */
export class LossDetector {
  private expected: number | null = null
  private pending = 0
  private shift = 0

  reset(): void {
    this.expected = null
    this.pending = 0
  }

  /** Returns how many blocks were lost, once that is certain; otherwise 0. */
  push(timestamp: number, durationMicroseconds: number): number {
    this.expected ??= timestamp
    const offset = timestamp - this.expected
    this.expected += durationMicroseconds
    if (Math.abs(offset) < durationMicroseconds / 2) {
      this.pending = 0
      this.expected += offset * FOLLOW
      return 0
    }
    if (this.pending === 0 || Math.abs(offset) < Math.abs(this.shift)) this.shift = offset
    this.pending++
    if (this.pending < CONFIRM_BLOCKS) return 0
    const lost = Math.max(0, Math.round(this.shift / durationMicroseconds))
    this.expected += this.shift
    this.pending = 0
    return lost
  }
}
