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

/** Shorter sounds in the silence are ticks: in the run-out groove there is one every 1.8 s, for ever. */
const TICK_SECONDS = 0.1

/** Tells music, the quiet between tracks and a suspiciously faint signal apart, from peak levels. */
export class SignalMonitor {
  private quietFor = 0
  private silentFor = 0
  private soundFor = 0
  private faintFor = 0
  private musicFor = 0

  update(peak: number, seconds: number): SignalKind {
    this.silentFor = peak < SILENCE_PEAK ? this.silentFor + seconds : 0
    if (peak < QUIET_PEAK) {
      this.quietFor += seconds
      this.soundFor = 0
    } else {
      this.soundFor += seconds
      if (this.soundFor >= TICK_SECONDS) this.quietFor = 0
    }
    if (peak >= MUSIC_PEAK) this.musicFor += seconds
    else if (peak >= SILENCE_PEAK) this.faintFor += seconds
    const low = this.musicFor < MUSIC_SECONDS && this.faintFor >= LOW_SECONDS
    if (low && this.silentFor < QUIET_SECONDS) return 'low'
    return this.quietFor >= QUIET_SECONDS ? 'quiet' : 'normal'
  }
}
