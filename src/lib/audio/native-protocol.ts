import type { DeviceInfo } from './devices'
import type { FailureKind } from './failure'
import type { SessionOptions } from './session'
import type { Spectrum } from './spectrum'
import type { Tone } from './tone'
import type { Report, SessionInfo } from './types'

/** Between the page and the audio process of the Mac app. The sound itself never comes this way. */

/** `call` is answered with a `result` or an `error`. */
export type EngineCommand =
  | { type: 'devices'; call: number }
  | { type: 'open'; call: number; session: number; options: SessionOptions }
  | { type: 'output'; call: number; session: number; sinkId: string }
  | { type: 'close'; call: number; session: number }
  | { type: 'gain'; session: number; gain: number }
  | { type: 'tone'; session: number; tone: Tone }
  | { type: 'buffer'; session: number; seconds: number }
  /** The picture of the sound is only needed while somebody can see it. */
  | { type: 'visible'; visible: boolean }

export type EngineMessage =
  | { type: 'result'; call: number; devices?: DeviceInfo[] }
  | { type: 'error'; call: number; kind: FailureKind; message: string }
  | { type: 'devices-changed' }
  | { type: 'info'; session: number; info: SessionInfo }
  | { type: 'report'; session: number; report: Report }
  | { type: 'spectrum'; session: number; spectrum: Spectrum }
  | { type: 'input-lost'; session: number }
  | { type: 'failure'; session: number; kind: FailureKind; message: string }
