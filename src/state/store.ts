import { create } from 'zustand'
import { browserEnvironment } from '../lib/audio/browser'
import { desktopEnvironment } from '../lib/audio/desktop'
import { connectMediaKeys } from '../lib/audio/media-keys'
import { nativeEnvironment } from '../lib/audio/native'
import { Player } from '../lib/audio/player'
import type { PlayerEnvironment, PlayerState } from '../lib/audio/player'
import { DESKTOP } from '../platform'
import { loadSettings, saveSettings } from './persistence'

function chooseEnvironment(): PlayerEnvironment {
  if (!DESKTOP || !window.needle) return browserEnvironment()
  return window.needle.native ? nativeEnvironment(window.needle) : desktopEnvironment(window.needle)
}

const environment = chooseEnvironment()

export const player = new Player(environment, loadSettings(environment.engine))

/** Mirror of the player's state for React. Levels bypass it: see `player.onReport`. */
export const usePlayer = create<PlayerState>()(() => player.state)

player.onState((state) => {
  usePlayer.setState(state)
  saveSettings(player.settings, environment.engine)
})

// The native engine gets them from the Mac app: src/state/desktop.ts.
if (environment.engine === 'browser') connectMediaKeys(player)
