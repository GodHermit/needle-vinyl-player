import { create } from 'zustand'
import { browserEnvironment } from '../lib/audio/browser'
import { connectMediaKeys } from '../lib/audio/media-keys'
import { Player } from '../lib/audio/player'
import type { PlayerState } from '../lib/audio/player'
import { loadSettings, saveSettings } from './persistence'

export const player = new Player(browserEnvironment(), loadSettings())

/** Mirror of the player's state for React. Levels bypass it: see `player.onReport`. */
export const usePlayer = create<PlayerState>()(() => player.state)

player.onState((state) => {
  usePlayer.setState(state)
  saveSettings(player.settings)
})

connectMediaKeys(player)
