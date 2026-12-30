import type { DeviceInfo } from './devices'
import type { FailureKind } from './failure'
import type { SessionOptions } from './session'
import type { Spectrum } from './spectrum'
import type { Tone } from './tone'
import type { Report, SessionInfo } from './types'

/** Between the page and the audio process of the Mac app. The sound itself never comes this way. */

/**
 * How the music reaches the output. `direct`: next to other apps. `spatial`: through the part of macOS
 * that offers Spatial Audio. `exclusive`: no other app can use the output.
 */
export const WAYS = ['direct', 'spatial', 'exclusive'] as const
export type Way = (typeof WAYS)[number]

/** What only the Mac app can do with an output. */
export interface OutputSettings {
  way: Way
  /** With Spatial Audio: left and right come from beside the listener. Otherwise from in front. */
  sides: boolean
  /** While a record plays, the output runs at the sample rate of the turntable. */
  matchRate: boolean
  /** The volume of the output itself is used, and Needle passes the music on at full level. */
  ownVolume: boolean
}

/** The chosen output as it is now. */
export interface OutputState {
  /** What was chosen; '' is the default of the system. */
  sinkId: string
  rate: number
  /** Of the output itself, 0 to 1; null if it has none that can be set. */
  volume: number | null
  /** What really happens, which may differ from the setting; null while nothing plays. */
  way: Way | null
  /** What Needle multiplies the samples with; 1 leaves them alone. Null while nothing plays. */
  gain: number | null
  /** The output has one speaker, which plays both sides mixed together. */
  mono: boolean
}

/** `call` is answered with a `result` or an `error`. */
export type EngineCommand =
  | { type: 'devices'; call: number }
  | { type: 'open'; call: number; session: number; options: SessionOptions }
  | { type: 'output'; call: number; session: number; sinkId: string }
  | { type: 'close'; call: number; session: number }
  | { type: 'gain'; session: number; gain: number }
  | { type: 'tone'; session: number; tone: Tone }
  | { type: 'buffer'; session: number; seconds: number }
  /** `gain` is the volume Needle would use, for the moment when `ownVolume` is switched on. */
  | { type: 'settings'; settings: OutputSettings; sinkId: string; gain: number }
  | { type: 'own-volume'; sinkId: string; volume: number }
  /** The picture of the sound is only needed while somebody can see it. */
  | { type: 'visible'; visible: boolean }

export type EngineMessage =
  | { type: 'result'; call: number; devices?: DeviceInfo[] }
  | { type: 'error'; call: number; kind: FailureKind; message: string }
  | { type: 'devices-changed' }
  | { type: 'output-state'; state: OutputState }
  | { type: 'info'; session: number; info: SessionInfo }
  | { type: 'report'; session: number; report: Report }
  | { type: 'spectrum'; session: number; spectrum: Spectrum }
  | { type: 'input-lost'; session: number }
  | { type: 'failure'; session: number; kind: FailureKind; message: string }
