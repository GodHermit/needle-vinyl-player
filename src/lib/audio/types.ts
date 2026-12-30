/** Sent by the audio thread at most 30 times a second. Levels are linear peaks since the last report. */
export interface WorkletReport {
  left: number
  right: number
  /** Null in basic mode, where the browser manages the buffer and does not tell. */
  buffer: BufferReport | null
}

export interface BufferReport {
  /** Silent while it fills. */
  buffering: boolean
  fillMs: number
  /** Extremes since the last report. */
  lowestMs: number
  highestMs: number
  underruns: number
  overflows: number
  recentres: number
}

export interface Report extends WorkletReport {
  /** 10 ms blocks the browser dropped before the app could read them; null when it cannot tell. */
  lost: number | null
  /** Times the output device ran out of audio, as counted by the browser; null when it cannot tell. */
  outputDropouts: number | null
}

/** Main thread → audio thread, on the node's own port. */
export type WorkletCommand =
  | { type: 'connect'; port: MessagePort }
  | { type: 'hold' }
  | { type: 'release' }
  | { type: 'target'; seconds: number }

/** Given to the audio thread when it starts. */
export interface OutputOptions {
  targetSeconds: number
}

/** Main thread → capture worker. */
export type WorkerCommand =
  | { type: 'read'; readable: ReadableStream<AudioData> }
  | { type: 'connect'; port: MessagePort }

/** Capture worker → main thread. */
export type WorkerMessage =
  /** The first audio arrived, or its format changed; sound resumes after the next `connect`. */
  | { type: 'format'; sampleRate: number; channels: number }
  | { type: 'lost'; total: number }
  | { type: 'ended' }
  | { type: 'failed'; message: string }

export type CaptureWarning = 'echo-cancellation' | 'noise-suppression' | 'auto-gain' | 'voice-isolation' | 'mono'

/** What plays the sound. Each names the devices in its own way. */
export type Engine = 'browser' | 'native'

export interface SessionInfo {
  /**
   * `basic` without a buffer of our own: switched off, or the browser has no MediaStreamTrackProcessor.
   * `native` past the browser.
   */
  mode: 'full' | 'basic' | 'native'
  /** Sample rate of the captured audio; null when a browser in basic mode does not tell. */
  inputRate: number | null
  /** Sample rate the app runs at. */
  contextRate: number
  /** Sample rate the browser uses for the output device. */
  outputRate: number
  channels: number
  warnings: CaptureWarning[]
}
