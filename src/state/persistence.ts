import type { Settings } from '../lib/audio/player'

const KEY = 'needle'

const DEFAULTS: Settings = { input: null, output: null, volume: 100 }

const device = (value: unknown): Settings['input'] => {
  if (typeof value !== 'object' || value === null) return null
  const { id, label } = value as Record<string, unknown>
  return typeof id === 'string' && typeof label === 'string' ? { id, label } : null
}

/** Remembered devices and volume. Anything missing or damaged falls back to the defaults. */
export function loadSettings(): Settings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return DEFAULTS
    const { input, output, volume } = saved as Record<string, unknown>
    return {
      input: device(input),
      output: device(output),
      volume: typeof volume === 'number' && volume >= 0 && volume <= 100 ? volume : DEFAULTS.volume,
    }
  } catch {
    return DEFAULTS
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Private windows may refuse storage; the app works without it.
  }
}
