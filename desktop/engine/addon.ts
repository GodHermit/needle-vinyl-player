import type { Spectrum } from '../../src/lib/audio/spectrum'
import type { BufferReport } from '../../src/lib/audio/types'

/** The compiled audio engine (desktop/native/addon.mm). */

export interface HardwareDevice {
  uid: string
  name: string
  /** Core Audio's four letters, such as `blue` or `usb `. */
  transport: string
  input: boolean
  output: boolean
}

/** dB for each band, and how much of the sound before and after the filters is heard. */
export interface ToneSettings {
  bands: readonly number[]
  untouched: number
  filtered: number
}

export interface Stats {
  left: number
  right: number
  buffer: BufferReport
  lost: number
  dropouts: number
  /** How often each device has called so far. */
  inputs: number
  outputs: number
}

export interface Health {
  inputAlive: boolean
  inputRate: number
  /** The output in use; '' when it could not be opened. */
  output: string
  outputRate: number
  outputLatencySeconds: number
}

/** Errors have a `kind`, a FailureKind. */
export interface Hardware {
  devices: () => HardwareDevice[]
  defaultOutput: () => string
  /** Devices came, went or changed, or the default output did. */
  onChange: (listener: () => void) => void
  /** Plays from the input to the output, at volume 0. */
  open: (options: { input: string; output: string; bufferSeconds: number; tone: ToneSettings }) => {
    rate: number
    channels: number
  }
  close: () => void
  setOutput: (uid: string) => void
  setVolume: (gain: number) => void
  setTone: (tone: ToneSettings) => void
  setBuffer: (seconds: number) => void
  /** Null when nothing is open. */
  stats: () => Stats | null
  spectrum: () => Spectrum | null
  health: () => Health | null
}

/** The same sound path without devices. Arrays hold all left samples, then all right ones. */
export interface Pipeline {
  input: (planar: Float32Array, sampleTime: number) => void
  output: (planar: Float32Array, sampleTime: number) => Float32Array
  setVolume: (gain: number) => void
  setTone: (tone: ToneSettings) => void
  setBuffer: (seconds: number) => void
  /** Before another output device: forgets what is waiting. */
  restart: () => void
  stats: () => Stats
  spectrum: (delaySeconds: number) => Spectrum
}

export interface MediaKeys {
  onMediaKey: (listener: (key: 'play' | 'stop' | 'toggle') => void) => void
  setNowPlaying: (playing: boolean) => void
}

export interface Addon extends Hardware, MediaKeys {
  Pipeline: new (sampleRate: number, bufferSeconds: number, tone: ToneSettings) => Pipeline
}
