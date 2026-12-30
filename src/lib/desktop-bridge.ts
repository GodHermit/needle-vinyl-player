import type { Theme } from '../state/view'

/** What the Mac app offers its page, and nothing more. Implemented in desktop/preload/index.ts. */
export interface DesktopBridge {
  /** Whether macOS lets Needle use audio inputs, without asking. */
  microphone: () => Promise<PermissionState>
  /** Asks, if macOS has not asked before. Resolves with the answer. */
  askForMicrophone: () => Promise<boolean>
  /** Gives the parts drawn by macOS the look of the page. */
  setTheme: (theme: Theme) => void
  /** Keeps the Mac awake while a record plays. */
  setPlaying: (playing: boolean) => void
}

declare global {
  interface Window {
    /** Only in the Mac app. */
    needle?: DesktopBridge
  }
}
