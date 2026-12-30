import type { DesktopBridge } from '../lib/desktop-bridge'
import { canStop } from '../lib/audio/status'
import { player } from './store'
import { useView } from './view'

/** Tells the Mac app what it needs to know about the page. */
export function connectDesktop(bridge: DesktopBridge): void {
  bridge.setTheme(useView.getState().theme)
  useView.subscribe(({ theme }, previous) => {
    if (theme !== previous.theme) bridge.setTheme(theme)
  })

  let playing = false
  player.onState(({ status }) => {
    if (canStop(status) === playing) return
    playing = !playing
    bridge.setPlaying(playing)
  })
}
