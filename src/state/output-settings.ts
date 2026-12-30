import { create } from 'zustand'
import { SYSTEM_DEFAULT } from '../lib/audio/devices'
import type { EngineLink } from '../lib/audio/native'
import { WAYS } from '../lib/audio/native-protocol'
import type { OutputSettings, OutputState, Way } from '../lib/audio/native-protocol'
import { volumeToGain } from '../lib/audio/player'
import { engineLink, player } from './store'

// What only the Mac app with its own audio engine can do with an output.

const KEY = 'needle-output'
/** For this long after a move of the slider, the output may still tell about an older one. */
const ECHO_MS = 400

/** Anything missing or damaged falls back to the defaults. */
export function loadOutputSettings(): OutputSettings {
  let saved: Partial<Record<keyof OutputSettings, unknown>> | null = null
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    // Damaged.
  }
  return {
    way: WAYS.find((way) => way === saved?.way) ?? 'direct',
    sides: saved?.sides !== false,
    matchRate: saved?.matchRate !== false,
    ownVolume: saved?.ownVolume === true,
  }
}

interface Output {
  settings: OutputSettings
  /** The output as the engine sees it; null until it has told. */
  state: OutputState | null
}

// Marked, so that the web version leaves it out.
export const useOutput = /* @__PURE__ */ create<Output>(() => ({ settings: loadOutputSettings(), state: null }))

const sinkId = () => (player.state.outputId === SYSTEM_DEFAULT ? '' : player.state.outputId)

function tell(link: EngineLink): void {
  const { settings } = useOutput.getState()
  link.tell({ type: 'settings', settings, sinkId: sinkId(), gain: volumeToGain(player.state.volume) })
}

export function setOutputSettings(change: Partial<OutputSettings>): void {
  const settings = { ...useOutput.getState().settings, ...change }
  useOutput.setState({ settings })
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Then it lasts until the app is closed.
  }
  if (engineLink) tell(engineLink)
}

let movedAt = -Infinity
/** The last thing the engine told, which the slider may be hiding. */
let told: OutputState | null = null
let settled: ReturnType<typeof setTimeout> | undefined
/** The last volume an output had of its own, while that was used. */
let lastOwn: number | null = null

/** 0 to 100, for the output itself. */
export function setOwnVolume(percent: number): void {
  const { state } = useOutput.getState()
  if (!state || !engineLink) return
  movedAt = performance.now()
  clearTimeout(settled)
  settled = setTimeout(() => useOutput.setState({ state: told }), ECHO_MS)
  const volume = percent / 100
  useOutput.setState({ state: { ...state, volume } })
  engineLink.send({ type: 'own-volume', sinkId: state.sinkId, volume })
}

/** The way the chosen output can be used: the system moves its default away from an exclusive one. */
export const possibleWay = (way: Way, outputId: string): Way =>
  way === 'exclusive' && outputId === SYSTEM_DEFAULT ? 'direct' : way

export function connectOutput(link: EngineLink): void {
  link.onOutputState = (state) => {
    const { state: shown, settings } = useOutput.getState()
    told = state
    // The slider must not jump back while it is being moved.
    const moving = shown?.sinkId === state.sinkId && state.volume !== null && performance.now() - movedAt < ECHO_MS
    useOutput.setState({ state: moving ? { ...state, volume: shown.volume } : state })
    if (!settings.ownVolume) lastOwn = null
    else lastOwn = shown?.volume ?? lastOwn
    if (lastOwn !== null && state.volume === null && state.rate > 0) {
      // This output leaves the volume to Needle, whose slider was out of sight and may be at full level.
      player.setVolume(Math.min(player.state.volume, Math.round(lastOwn * 100)))
      lastOwn = null
    }
  }
  tell(link)
  let known = sinkId()
  player.onState(() => {
    if (known === sinkId()) return
    known = sinkId()
    tell(link)
  })
}
