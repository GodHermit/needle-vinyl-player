import { useEffect } from 'react'
import { isActive } from '../lib/audio/status'
import { player } from '../state'

/**
 * Controls (and anything inside a menu or popover) keep the Space key for themselves.
 * Not the volume slider: Space does nothing there, and it keeps the focus after a drag.
 */
const CONTROLS =
  'a, button, input, select, textarea, [contenteditable], [role=listbox], [role=dialog]'

/** Space plays and stops, unless a control has the focus. */
export function useSpaceKey(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.defaultPrevented) return
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest(CONTROLS)) return
      // Otherwise the page scrolls.
      event.preventDefault()
      if (event.repeat) return
      const { status } = player.state
      if (isActive(status) || status === 'input-lost') void player.stop()
      else void player.play()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
