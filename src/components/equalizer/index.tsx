import { useEffect, useRef } from 'react'
import { isPlaying } from '../../lib/audio/status'
import { player, usePlayer } from '../../state'
import { useView } from '../../state/view'
import { EqualizerView } from './equalizer-view'

/** With reduced motion the bars change a few times a second and do not dance. */
const CALM_INTERVAL_MS = 400

/** The music as it sounds right now. Decorative: the status says in words whether it plays. */
export function Equalizer({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<EqualizerView>(null)
  const live = usePlayer((s) => isPlaying(s.status))
  const dark = useView((s) => s.dark)

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const equalizer = new EqualizerView(element)
    view.current = equalizer
    const observer = new ResizeObserver(([{ contentRect }]) => equalizer.resize(contentRect.width, contentRect.height))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // At rest nothing else would bring the new colours.
  useEffect(() => view.current?.draw(), [dark])

  useEffect(() => {
    const equalizer = view.current
    if (!live || !equalizer) return
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let updatedAt = 0
    // The browser pauses this by itself while the page is hidden.
    let frame = requestAnimationFrame(function animate(now) {
      frame = requestAnimationFrame(animate)
      if (calm && now - updatedAt < CALM_INTERVAL_MS) return
      updatedAt = now
      equalizer.update(player.readSpectrum(), now)
    })
    return () => {
      cancelAnimationFrame(frame)
      equalizer.clear()
    }
  }, [live])

  return (
    <div aria-hidden className={className}>
      <canvas ref={canvas} className="block size-full" />
    </div>
  )
}
