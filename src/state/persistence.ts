import { BUFFER_SECONDS } from '../lib/audio/constants'
import type { BufferSize } from '../lib/audio/constants'
import type { Settings } from '../lib/audio/player'
import { FLAT, parseTone } from '../lib/audio/tone'
import type { Engine } from '../lib/audio/types'

const KEY = 'needle'

const DEFAULTS: Settings = { input: null, output: null, volume: 100, tone: FLAT, customTone: null, buffer: 'normal' }

const device = (value: unknown): Settings['input'] => {
  if (typeof value !== 'object' || value === null) return null
  const { id, label } = value as Record<string, unknown>
  return typeof id === 'string' && typeof label === 'string' ? { id, label } : null
}

const isBufferSize = (value: unknown): value is BufferSize =>
  typeof value === 'string' && Object.hasOwn(BUFFER_SECONDS, value)

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function read(): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return isRecord(saved) ? saved : {}
  } catch {
    return {}
  }
}

/**
 * Remembered devices, volume, tone and buffer. Anything missing or damaged falls back to the defaults.
 * The native engine has devices of its own: the same headphones have another id there, and an output
 * is found by its id only.
 */
export function loadSettings(engine: Engine): Settings {
  const saved = read()
  const { volume, tone, customTone, buffer } = saved
  const { input, output } = engine === 'browser' ? saved : isRecord(saved.native) ? saved.native : {}
  return {
    input: device(input),
    output: device(output),
    volume: typeof volume === 'number' && volume >= 0 && volume <= 100 ? volume : DEFAULTS.volume,
    tone: parseTone(tone) ?? DEFAULTS.tone,
    customTone: parseTone(customTone),
    buffer: isBufferSize(buffer) ? buffer : DEFAULTS.buffer,
  }
}

export function saveSettings({ input, output, ...shared }: Settings, engine: Engine): void {
  const devices = engine === 'browser' ? { input, output } : { native: { input, output } }
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), ...devices, ...shared }))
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
