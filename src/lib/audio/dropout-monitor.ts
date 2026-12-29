/** Devices often skip while they start or are switched to; that says nothing about the connection. */
const SETTLE_SECONDS = 3
const WINDOW_SECONDS = 60
/** Gaps this soon after the start of a moment belong to it. */
const MOMENT_SECONDS = 5
/** Separate moments within the window, not single gaps: one hiccup can count many of those. */
const MOMENTS = 3

/** Notices an output that keeps cutting out, from the browser's running total of gaps. */
export class DropoutMonitor {
  private clock = 0
  private total: number | null = null
  private lastMomentAt = -Infinity
  private moments: number[] = []

  /** Returns true while the output has cut out repeatedly within the last minute. */
  update(total: number | null, seconds: number): boolean {
    this.clock += seconds
    if (total === null) return false
    if (this.total !== null && total > this.total && this.clock > SETTLE_SECONDS) {
      if (this.clock - this.lastMomentAt >= MOMENT_SECONDS) {
        this.moments.push(this.clock)
        this.lastMomentAt = this.clock
      }
    }
    this.total = total
    this.moments = this.moments.filter((moment) => moment > this.clock - WINDOW_SECONDS)
    return this.moments.length >= MOMENTS
  }
}
