import {
  BUFFER_CAPACITY_SECONDS,
  CROSSFADE_SECONDS,
  EDGE_FADE_SECONDS,
  FILL_AVERAGE_SECONDS,
  QUIET_PEAK,
  QUIET_SECONDS,
  RECENTRE_TOLERANCE_SECONDS,
} from './constants'

/**
 * Stereo buffer between two clocks: written at the turntable's pace, read at the output's.
 *
 * - Sound starts once the buffer holds the target amount.
 * - Underrun: fades out, refills to the target, fades back in.
 * - Overflow: drops the oldest audio back to the target, with a crossfade.
 * - Re-centring: after a long enough quiet passage the fill returns to the target, with a crossfade.
 *
 * Outside those moments samples pass through unchanged. Everything is preallocated: `write` and
 * `read` never allocate, so both are safe on the audio thread.
 */
export class RingBuffer {
  readonly capacity: number
  /** Fill in frames at which sound starts, and to which jumps return. */
  target: number

  underruns = 0
  overflows = 0
  recentres = 0
  /** Smallest and largest fill since `resetExtremes`. */
  lowestFill = 0
  highestFill = 0

  private readonly sampleRate: number
  private readonly left: Float32Array
  private readonly right: Float32Array
  private readonly edgeFade: number
  private readonly quietFrames: number
  private readonly tolerance: number
  private readonly averageFrames: number

  /** Index of the next frame to read, frames waiting, and already-read frames that are still intact. */
  private readIndex = 0
  private size = 0
  private history = 0

  /** Silent until the buffer holds the target amount. */
  private filling = true
  private held = false
  /** Fading out, to wait in silence until the target is reached. */
  private ending = false
  /** Position of the start / underrun fade: 0 = silent, `edgeFade` = untouched. */
  private fade = 0

  /** What would have played next at the last jump; blended into what plays instead. */
  private readonly tailLeft: Float32Array
  private readonly tailRight: Float32Array
  private readonly crossfade: number
  /** Position in the running crossfade; equal to `crossfade` when there is none. */
  private crossed: number

  /** Frames written since the last sample above the quiet threshold. */
  private quietRun = 0

  /** Running sum of the fill, weighted by frames read, and the average of the last full window. */
  private fillSum = 0
  private fillFrames = 0
  private averageFill = -1

  constructor(sampleRate: number, targetSeconds: number) {
    this.sampleRate = sampleRate
    this.capacity = Math.round(sampleRate * BUFFER_CAPACITY_SECONDS)
    this.target = Math.round(sampleRate * targetSeconds)
    this.edgeFade = Math.round(sampleRate * EDGE_FADE_SECONDS)
    this.crossfade = Math.round(sampleRate * CROSSFADE_SECONDS)
    this.crossed = this.crossfade
    this.quietFrames = Math.round(sampleRate * QUIET_SECONDS)
    this.tolerance = Math.round(sampleRate * RECENTRE_TOLERANCE_SECONDS)
    this.averageFrames = Math.round(sampleRate * FILL_AVERAGE_SECONDS)
    this.left = new Float32Array(this.capacity)
    this.right = new Float32Array(this.capacity)
    this.tailLeft = new Float32Array(this.crossfade)
    this.tailRight = new Float32Array(this.crossfade)
  }

  /** Frames waiting to be played. */
  get fill(): number {
    return this.size
  }

  /** True while silent and waiting for the target amount. */
  get buffering(): boolean {
    return this.filling
  }

  resetExtremes(): void {
    this.lowestFill = this.size
    this.highestFill = this.size
  }

  /** Empties the buffer and stays silent until `release` (used while the output is switched). */
  hold(): void {
    this.held = true
    this.filling = true
    this.ending = false
    this.fade = 0
    this.crossed = this.crossfade
    this.size = 0
    this.history = 0
    this.resetExtremes()
  }

  release(): void {
    this.held = false
  }

  /**
   * Changes the target, also while playing. More: fades out, waits for the extra audio and carries
   * on where it stopped. Less: skips ahead with a crossfade. Neither counts as a fault.
   */
  setTarget(seconds: number): void {
    const previous = this.target
    this.target = Math.round(this.sampleRate * seconds)
    if (this.filling) return
    if (this.target < previous) {
      if (this.size > this.target) this.jump(this.size - this.target)
    } else if (this.size < this.target) {
      this.ending = true
    }
  }

  /** Adds stereo audio stored one channel after the other: all left samples, then all right samples. */
  write(planar: Float32Array): void {
    const frames = planar.length >> 1
    // In slices, so that one slice always fits next to what an overflow keeps.
    for (let start = 0; start < frames; start += this.target) {
      this.writeSlice(planar, start, Math.min(frames, start + this.target), frames)
    }
  }

  private writeSlice(planar: Float32Array, start: number, end: number, rightOffset: number): void {
    const count = end - start
    if (this.size + count > this.capacity) {
      const excess = this.size + count - this.target
      if (this.filling) {
        // Nothing is playing yet, so nothing audible is lost.
        this.move(excess)
      } else {
        this.overflows++
        this.jump(excess)
      }
    }
    let index = (this.readIndex + this.size) % this.capacity
    for (let i = start; i < end; i++) {
      const l = planar[i]
      const r = planar[rightOffset + i]
      this.left[index] = l
      this.right[index] = r
      if (++index === this.capacity) index = 0
      if (l > QUIET_PEAK || l < -QUIET_PEAK || r > QUIET_PEAK || r < -QUIET_PEAK) this.quietRun = 0
      else this.quietRun++
    }
    this.size += count
    this.history = Math.min(this.history, this.capacity - this.size)
    if (this.size > this.highestFill) this.highestFill = this.size
  }

  /** Fills both outputs with the next frames, or with silence while the buffer fills up. */
  read(left: Float32Array, right: Float32Array): void {
    const frames = left.length
    if (this.filling) {
      if (this.held || this.size < this.target) {
        left.fill(0)
        right.fill(0)
        return
      }
      // A pile-up is skipped; one chunk too many is kept, so a refill loses nothing.
      if (this.size - this.target > this.tolerance) this.move(this.size - this.target)
      this.filling = false
      this.fade = 0
      this.restartAverage()
      this.resetExtremes()
    }

    if (!this.ending) {
      if (this.size < frames + this.edgeFade) {
        this.ending = true
        this.underruns++
      } else {
        this.updateAverage(frames)
        this.recentreIfQuiet()
      }
    }

    for (let i = 0; i < frames; i++) {
      if (this.ending && (this.fade === 0 || this.size === 0)) {
        // Faded out: keep what is left and wait for more.
        this.ending = false
        this.filling = true
        this.fade = 0
        if (this.size < this.lowestFill) this.lowestFill = this.size
        left.fill(0, i)
        right.fill(0, i)
        return
      }
      let l = this.left[this.readIndex]
      let r = this.right[this.readIndex]
      if (this.crossed < this.crossfade) {
        const mix = (this.crossed + 1) / (this.crossfade + 1)
        l = this.tailLeft[this.crossed] * (1 - mix) + l * mix
        r = this.tailRight[this.crossed] * (1 - mix) + r * mix
        this.crossed++
      }
      if (this.ending) this.fade--
      else if (this.fade < this.edgeFade) this.fade++
      if (this.fade < this.edgeFade) {
        const gain = this.fade / this.edgeFade
        l *= gain
        r *= gain
      }
      left[i] = l
      right[i] = r
      this.move(1)
    }
    if (this.size < this.lowestFill) this.lowestFill = this.size
  }

  private updateAverage(frames: number): void {
    this.fillSum += this.size * frames
    this.fillFrames += frames
    if (this.fillFrames < this.averageFrames) return
    this.averageFill = Math.round(this.fillSum / this.fillFrames)
    this.fillSum = 0
    this.fillFrames = 0
  }

  private restartAverage(): void {
    this.averageFill = -1
    this.fillSum = 0
    this.fillFrames = 0
  }

  /** Quiet is measured on what comes in, so both the waiting and the just-played audio are quiet here. */
  private recentreIfQuiet(): void {
    if (this.quietRun < Math.max(this.quietFrames, this.size)) return
    if (this.crossed < this.crossfade || this.averageFill < 0) return
    const distance = this.averageFill - this.target
    if (Math.abs(distance) <= this.tolerance) return
    // Room on both sides: enough waiting audio left after the jump, or enough old audio to replay.
    if (this.size - distance < this.target / 2 || this.size < this.crossfade) return
    if (distance < 0 && this.history < -distance) return
    this.recentres++
    this.quietRun = 0
    this.jump(distance)
  }

  /** Moves the read position; a negative distance replays audio that was already played. */
  private move(frames: number): void {
    this.readIndex = (this.readIndex + frames + this.capacity) % this.capacity
    this.size -= frames
    this.history = Math.min(this.history + frames, this.capacity - this.size)
  }

  /** `move`, hidden by a crossfade from what would have played next. */
  private jump(frames: number): void {
    const pending = this.crossfade - this.crossed
    for (let i = 0; i < this.crossfade; i++) {
      const index = (this.readIndex + i) % this.capacity
      let l = this.left[index]
      let r = this.right[index]
      if (i < pending) {
        // A crossfade is still running: continue from its mix, not from the bare audio.
        const from = this.crossed + i
        const mix = (from + 1) / (this.crossfade + 1)
        l = this.tailLeft[from] * (1 - mix) + l * mix
        r = this.tailRight[from] * (1 - mix) + r * mix
      }
      this.tailLeft[i] = l
      this.tailRight[i] = r
    }
    this.crossed = 0
    this.move(frames)
    this.restartAverage()
  }
}
