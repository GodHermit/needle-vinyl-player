import type { Hardware } from './addon'
import { until } from './until'

/** How long an output may take for a new volume. */
const PATIENCE_MS = 300
/** Outputs round a volume. A key on the keyboard changes it by twice as much. */
const near = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 0.03

/** Hands the volume over between Needle and the output, without a jump in the music. */
export class OwnVolume {
  private readonly hardware: Pick<Hardware, 'deviceVolume' | 'setDeviceVolume' | 'volumeChangedBy' | 'decibelsBetween'>
  private readonly taken: () => void
  /** The volume the output had before, and what it was turned down to. */
  private lowered: { uid: string; from: number; to: number; rest: number } | null = null
  /** It is still turning itself down. */
  private busy = ''
  /** Counts the changes of mind. */
  private turn = 0

  /** `taken`: a new `gain` is ready after `takeOver`. */
  constructor(hardware: OwnVolume['hardware'], taken: () => void) {
    this.hardware = hardware
    this.taken = taken
  }

  /**
   * What Needle does while the output has the volume: nothing (1), unless the output could not go down
   * as far as it should have. Until it is down, Needle goes on with its own gain.
   */
  gain(uid: string, own: number): number {
    if (this.busy === uid) return own
    return this.lowered?.uid === uid ? this.lowered.rest : 1
  }

  /** The output turns itself down by the gain of Needle. */
  async takeOver(uid: string, gain: number): Promise<void> {
    const turn = ++this.turn
    this.busy = ''
    const from = this.hardware.deviceVolume(uid)
    if (from === null) return
    // It was switched off a moment ago and is still turned down.
    if (this.lowered?.uid === uid && near(from, this.lowered.to)) return
    const wanted = gain > 0 ? this.hardware.volumeChangedBy(uid, 20 * Math.log10(gain)) : 0
    this.lowered = { uid, from, to: wanted, rest: 1 }
    if (gain === 1) return
    this.busy = uid
    this.hardware.setDeviceVolume(uid, wanted)
    await until(() => near(this.hardware.deviceVolume(uid), wanted), PATIENCE_MS)
    if (turn !== this.turn) return
    const to = this.hardware.deviceVolume(uid) ?? from
    const achieved = 10 ** (this.hardware.decibelsBetween(uid, from, to) / 20)
    // Rounding by a decibel is not worth changing every sample for. From silence, the output goes to the
    // quietest it can do.
    const enough = gain === 0 || from === 0 || achieved <= gain * 1.12
    this.lowered = { uid, from, to, rest: enough ? 1 : gain / achieved }
    this.busy = ''
    this.taken()
  }

  /**
   * Call when Needle turns the music down itself again. `quiet` ends when nothing louder is on its way
   * any more. A volume somebody has set meanwhile stays.
   */
  async giveBack(quiet: Promise<void>): Promise<void> {
    const turn = ++this.turn
    this.busy = ''
    await quiet
    // Switched on again.
    if (turn !== this.turn) return
    const { lowered } = this
    this.lowered = null
    const now = lowered && this.hardware.deviceVolume(lowered.uid)
    // Silence is always meant, however near it is.
    if (lowered && near(now, lowered.to) && (now !== 0 || lowered.to === 0)) {
      this.hardware.setDeviceVolume(lowered.uid, lowered.from)
    }
  }
}
