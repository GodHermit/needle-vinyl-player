import { create } from 'zustand'

// The Mac app replaces itself, as long as a new version has the same certificate. Otherwise it only tells about it.
// The web version has updates.ts.

const KEY = 'needle-updates'
const HOUR_MS = 60 * 60 * 1000
const CHECK_EVERY_MS = 24 * HOUR_MS

interface AppUpdate {
  /** Whether Needle looks for new versions by itself. */
  automatic: boolean
  /** The newer version that was found. */
  version: string | null
  /** `ready`: it is installed when Needle quits. `by-hand`: Needle cannot replace itself with it. */
  stage: 'downloading' | 'ready' | 'by-hand'
  /** The version that the user does not want to hear about until Needle is opened again. */
  later: string | null
  /** Whether the steps for installing it are open. */
  installing: boolean
}

export function loadAutomatic(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'manual'
  } catch {
    return true
  }
}

// Marked, so that the web version leaves it out.
export const useAppUpdate = /* @__PURE__ */ create<AppUpdate>(() => ({
  automatic: loadAutomatic(),
  version: null,
  stage: 'by-hand',
  later: null,
  installing: false,
}))

/** When a check last worked. */
let checkedAt = 0

async function look(wanted: () => boolean): Promise<void> {
  const needle = window.needle!
  const found = await needle.findUpdate()
  if (!wanted()) return
  checkedAt = Date.now()
  const known = useAppUpdate.getState()
  // One that is ready stays ready, also while a newer release is still being built.
  if (!found) return known.stage === 'ready' ? undefined : useAppUpdate.setState({ version: null })
  // A download that did not work is worth another try.
  if (found.version === known.version && known.stage !== 'by-hand') return
  const { version, byItself } = found
  useAppUpdate.setState({ version, stage: byItself ? 'downloading' : 'by-hand' })
  if (!byItself) return
  // Meanwhile, an even newer one may have been found.
  const current = () => useAppUpdate.getState().version === version
  try {
    const ready = await needle.downloadUpdate()
    if (current()) useAppUpdate.setState({ stage: ready ? 'ready' : 'by-hand' })
  } catch (error) {
    checkedAt = 0
    if (current()) useAppUpdate.setState({ version: null })
    throw error
  }
}

/** Looks for a new version now, and downloads it; fails if the internet does. */
export const checkForUpdate = () => look(() => true)

/** Without internet, it says nothing and tries again an hour later. */
function checkByItself(): void {
  const automatic = () => useAppUpdate.getState().automatic
  if (automatic()) look(automatic).catch(() => {})
}

export function setAutomatic(automatic: boolean): void {
  useAppUpdate.setState({ automatic })
  try {
    localStorage.setItem(KEY, automatic ? 'automatic' : 'manual')
  } catch {
    // Then it lasts until the app is closed.
  }
  checkByItself()
}

/** Looks for a new version now, and once a day while the app stays open. */
export function connectAppUpdates(): void {
  checkByItself()
  // Asked every hour, because a timer stands still while the Mac sleeps.
  setInterval(() => {
    if (Date.now() - checkedAt >= CHECK_EVERY_MS) checkByItself()
  }, HOUR_MS)
}
