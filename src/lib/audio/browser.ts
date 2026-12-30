import { BUFFER_SIZES } from './constants'
import type { PlayerEnvironment } from './player'
import { Session, canChooseOutput, captureConstraints, captureFailure, hasDirectCapture } from './session'

const microphone = async () => {
  try {
    return await navigator.permissions.query({ name: 'microphone' })
  } catch {
    // Some browsers do not know this permission; then we ask on the first click.
    return null
  }
}

/** The real browser behind a Player. */
export const browserEnvironment = (): PlayerEnvironment => ({
  engine: 'browser',
  canChooseOutput: canChooseOutput(),
  canSetBuffer: hasDirectCapture(),
  bufferSizes: BUFFER_SIZES,
  async requestAccess() {
    const stream = await navigator.mediaDevices
      .getUserMedia({ audio: captureConstraints() })
      .catch((error: unknown) => Promise.reject(captureFailure(error)))
    stream.getTracks().forEach((track) => track.stop())
  },
  queryAccess: async () => (await microphone())?.state ?? 'prompt',
  onAccessChange(listener) {
    void microphone().then((permission) => permission?.addEventListener('change', listener))
  },
  enumerateDevices: () => navigator.mediaDevices.enumerateDevices(),
  onDeviceChange: (listener) => navigator.mediaDevices.addEventListener('devicechange', listener),
  createSession: (options, events) => new Session(options, events),
  now: () => performance.now(),
})
