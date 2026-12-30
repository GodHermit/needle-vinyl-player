import type { Theme } from '../state/view'

export type MediaKey = 'play' | 'stop' | 'toggle'

/** What the Mac app offers its page, and nothing more. Implemented in desktop/preload/index.ts. */
export interface DesktopBridge {
  /** False when the audio process did not start; then the engine of the browser plays. */
  native: boolean
  /**
   * Sends the window a port to the audio process, which is started again if it has ended: a message
   * 'needle-engine'. The port speaks src/lib/audio/native-protocol.ts.
   */
  connectEngine: () => Promise<void>
  /** The play/pause key and the buttons of headphones; only with the native engine. */
  onMediaKey: (listener: (key: MediaKey) => void) => void
  /** Whether macOS lets Needle use audio inputs, without asking. */
  microphone: () => Promise<PermissionState>
  /** Asks, if macOS has not asked before. Resolves with the answer. */
  askForMicrophone: () => Promise<boolean>
  /** Gives the parts drawn by macOS the look of the page. */
  setTheme: (theme: Theme) => void
  /** Keeps the Mac awake while a record plays, and shows it as "Now playing". */
  setPlaying: (playing: boolean) => void
}

declare global {
  interface Window {
    /** Only in the Mac app. */
    needle?: DesktopBridge
  }
}
