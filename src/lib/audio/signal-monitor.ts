import { QUIET_PEAK, QUIET_SECONDS } from './constants'

export type SignalKind = 'normal' | 'quiet' | 'low'

/** Music from a turntable set to LINE regularly peaks above this: -35 dBFS. */
const MUSIC_PEAK = 10 ** (-35 / 20)
/** Below this there is no record playing at all: -60 dBFS. */
const SILENCE_PEAK = 10 ** (-60 / 20)
/** Faint signal needed before we suggest the LINE switch is wrong. */
const LOW_SECONDS = 20
/** Music needed to rule that out for this session (longer than the thump of the needle landing). */
const MUSIC_SECONDS = 1

/** Tells music, the quiet between tracks and a suspiciously faint signal apart, from peak levels. */
export class SignalMonitor {
  private quietFor = 0
  private faintFor = 0
  private musicFor = 0

  update(peak: number, seconds: number): SignalKind {
    this.quietFor = peak < QUIET_PEAK ? this.quietFor + seconds : 0
    if (peak >= MUSIC_PEAK) this.musicFor += seconds
    else if (peak >= SILENCE_PEAK) this.faintFor += seconds
    if (this.musicFor < MUSIC_SECONDS && this.faintFor >= LOW_SECONDS) return 'low'
    return this.quietFor >= QUIET_SECONDS ? 'quiet' : 'normal'
  }
}
