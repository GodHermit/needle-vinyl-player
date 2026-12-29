import { BUFFER_SECONDS } from '../lib/audio/constants'
import type { BufferSize } from '../lib/audio/constants'
import type { Settings } from '../lib/audio/player'
import { FLAT, parseTone } from '../lib/audio/tone'

const KEY = 'needle'

const DEFAULTS: Settings = { input: null, output: null, volume: 100, tone: FLAT, customTone: null, buffer: 'normal' }

const device = (value: unknown): Settings['input'] => {
  if (typeof value !== 'object' || value === null) return null
  const { id, label } = value as Record<string, unknown>
  return typeof id === 'string' && typeof label === 'string' ? { id, label } : null
}

const isBufferSize = (value: unknown): value is BufferSize =>
  typeof value === 'string' && Object.hasOwn(BUFFER_SECONDS, value)

/** Remembered devices, volume, tone and buffer. Anything missing or damaged falls back to the defaults. */
export function loadSettings(): Settings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return DEFAULTS
    const { input, output, volume, tone, customTone, buffer } = saved as Record<string, unknown>
    return {
      input: device(input),
      output: device(output),
      volume: typeof volume === 'number' && volume >= 0 && volume <= 100 ? volume : DEFAULTS.volume,
      tone: parseTone(tone) ?? DEFAULTS.tone,
      customTone: parseTone(customTone),
      buffer: isBufferSize(buffer) ? buffer : DEFAULTS.buffer,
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

const DETAILS_KEY = 'needle-details'

/** Whether the details were left open. */
export function loadDetails(): boolean {
  try {
    return localStorage.getItem(DETAILS_KEY) === 'open'
  } catch {
    return false
  }
}

export function saveDetails(open: boolean): void {
  try {
    localStorage.setItem(DETAILS_KEY, open ? 'open' : 'closed')
  } catch {
    // As above.
  }
}
