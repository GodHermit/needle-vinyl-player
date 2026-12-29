/** Web APIs that TypeScript's DOM library does not include yet. */

/** https://w3c.github.io/mediacapture-transform/, with audio as Chrome ships it. */
interface MediaStreamTrackProcessor {
  readonly readable: ReadableStream<AudioData>
}

declare var MediaStreamTrackProcessor:
  | {
      new (init: { track: MediaStreamTrack; maxBufferSize?: number }): MediaStreamTrackProcessor
    }
  | undefined

interface AudioContext {
  /** Missing in browsers that cannot choose an output. '' is the system default. */
  setSinkId?(sinkId: string): Promise<void>
  /** Chrome 146 and later. */
  readonly playbackStats?: { readonly underrunEvents: number }
}

interface MediaTrackConstraintSet {
  voiceIsolation?: ConstrainBoolean
}

interface MediaTrackSupportedConstraints {
  voiceIsolation?: boolean
}

interface MediaTrackSettings {
  voiceIsolation?: boolean
}

interface AudioContextOptions {
  sinkId?: string
}
