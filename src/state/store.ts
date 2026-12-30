import { create } from 'zustand'
import { browserEnvironment } from '../lib/audio/browser'
import { desktopEnvironment } from '../lib/audio/desktop'
import { connectMediaKeys } from '../lib/audio/media-keys'
import { Player } from '../lib/audio/player'
import type { PlayerState } from '../lib/audio/player'
import { DESKTOP } from '../platform'
import { loadSettings, saveSettings } from './persistence'

const environment = DESKTOP && window.needle ? desktopEnvironment(window.needle) : browserEnvironment()

export const player = new Player(environment, loadSettings(environment.engine))

/** Mirror of the player's state for React. Levels bypass it: see `player.onReport`. */
export const usePlayer = create<PlayerState>()(() => player.state)

player.onState((state) => {
  usePlayer.setState(state)
  saveSettings(player.settings, environment.engine)
})

connectMediaKeys(player)
