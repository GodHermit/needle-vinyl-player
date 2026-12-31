import type { DesktopBridge } from '../lib/desktop-bridge'
import { canStop } from '../lib/audio/status'
import { connectAppUpdates } from './app-updates'
import { connectOutput } from './output-settings'
import { engineLink, player } from './store'
import { useView } from './view'

/** Tells the Mac app what it needs to know about the page. */
export function connectDesktop(bridge: DesktopBridge): void {
  bridge.setTheme(useView.getState().theme)
  useView.subscribe(({ theme }, previous) => {
    if (theme !== previous.theme) bridge.setTheme(theme)
  })

  if (engineLink) connectOutput(engineLink)
  connectAppUpdates()

  bridge.onMediaKey((key) => {
    const stop = key === 'stop' || (key === 'toggle' && canStop(player.state.status))
    void (stop ? player.stop() : player.play())
  })

  // After loading the page again, the app may still think that a record plays.
  let playing = false
  bridge.setPlaying(playing)
  player.onState(({ status }) => {
    if (canStop(status) === playing) return
    playing = !playing
    bridge.setPlaying(playing)
  })
}
