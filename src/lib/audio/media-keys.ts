import { SYSTEM_DEFAULT } from './devices'
import type { Player } from './player'
import silence from './silence.flac'
import { canStop } from './status'

/**
 * The play/pause key of the keyboard, the buttons on headphones and the system's "Now playing".
 *
 * Browsers offer them only to pages that play a media element, and not to Web Audio, which carries
 * the music here. So a silent file loops next to it, and is paused while Needle is stopped: that
 * keeps the keys here, so that the same key can start the music again.
 */
export function connectMediaKeys(player: Pick<Player, 'onState' | 'play' | 'stop'>): void {
  if (!('mediaSession' in navigator)) return
  const { mediaSession } = navigator
  const stop = () => void player.stop()
  mediaSession.setActionHandler('play', () => void player.play())
  mediaSession.setActionHandler('pause', stop)
  mediaSession.setActionHandler('stop', stop)

  let audio: HTMLAudioElement | null = null
  let playing = false
  let sink = SYSTEM_DEFAULT
  player.onState(({ status, outputId }) => {
    const next = canStop(status)
    if (next && !audio) {
      audio = new Audio(silence)
      audio.loop = true
      mediaSession.metadata = new MediaMetadata({ title: 'Your record', artist: 'Needle' })
      // A record has no known end, and nothing to seek in.
      mediaSession.setPositionState({ duration: Infinity })
    }
    if (!audio) return
    if (outputId !== sink) {
      sink = outputId
      // Follow the music, so that no other device is kept awake. It is silent, so failing is harmless.
      audio.setSinkId?.(sink === SYSTEM_DEFAULT ? '' : sink).catch(() => {})
    }
    if (next === playing) return
    playing = next
    if (!playing) {
      audio.pause()
      return
    }
    // An output that disappeared may have broken it.
    if (audio.error) audio.load()
    // Refused, or overtaken by a pause: the music plays all the same.
    audio.play().catch(() => {})
  })
}
