import type { Theme } from '../state/view'

export type MediaKey = 'play' | 'stop' | 'toggle'

export interface FoundUpdate {
  version: string
  /** False if it has to be downloaded by hand, because it is signed with another certificate than this app. */
  byItself: boolean
}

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
  /** Asks GitHub for a newer version. Null if there is none; fails if GitHub cannot be reached. */
  findUpdate: () => Promise<FoundUpdate | null>
  /**
   * Downloads the version that was found; it is installed when Needle quits.
   * False if macOS refuses it, so that it has to be downloaded by hand; fails if the internet does.
   */
  downloadUpdate: () => Promise<boolean>
  /** Closes Needle and opens the new version. */
  installUpdate: () => void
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
