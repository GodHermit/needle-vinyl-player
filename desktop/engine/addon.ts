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
  /** It has one speaker, which plays both sides mixed together. */
  outputMono: boolean
}

/** Errors have a `kind`, a FailureKind. */
export interface Hardware {
  devices: () => HardwareDevice[]
  defaultOutput: () => string
  /** Devices came, went or changed, or the default output did. The second one is about `deviceVolume`. */
  onChange: (listener: () => void, volumeListener: () => void) => void
  /** Listens to the input, at volume 0. `setOutput` then plays it. */
  open: (options: { input: string; bufferSeconds: number; tone: ToneSettings }) => { rate: number; channels: number }
  close: () => void
  closeOutput: () => void
  /** `sides`: with Spatial Audio, left and right come from beside the listener instead of in front. */
  setOutput: (uid: string, spatial: boolean, sides: boolean) => void
  setVolume: (gain: number) => void
  setTone: (tone: ToneSettings) => void
  setBuffer: (seconds: number) => void
  /** Null when nothing is open. */
  stats: () => Stats | null
  spectrum: () => Spectrum | null
  health: () => Health | null

  // What can be set on an output itself.

  /** Takes it for this app alone, or gives it back. False when it refuses. */
  claim: (uid: string, exclusive: boolean) => boolean
  /** 0 when it is not connected. */
  sampleRate: (uid: string) => number
  canRunAt: (uid: string, rate: number) => boolean
  /** Takes a moment: `sampleRate` tells when it is done. */
  setSampleRate: (uid: string, rate: number) => void
  setDefaultOutput: (uid: string) => void
  /** 0 to 1, or null if it has none that can be set. The second listener of `onChange` tells about the last one asked for. */
  deviceVolume: (uid: string) => number | null
  setDeviceVolume: (uid: string, volume: number) => void
  /** The volume at which the output would be this much louder. */
  volumeChangedBy: (uid: string, decibels: number) => number
  /** How much louder the output is at volume `to` than at `from`. */
  decibelsBetween: (uid: string, from: number, to: number) => number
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
