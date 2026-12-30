import { join } from 'node:path'
import type { MediaKeys } from '../engine/addon'

/**
 * The play/pause key, the buttons of headphones and "Now playing". macOS gives them to an app, not to
 * the process that makes the sound, so the compiled module is also loaded here.
 */
export function mediaKeys(): MediaKeys {
  try {
    return require(join(__dirname, 'needle.node')) as MediaKeys
  } catch (error) {
    // The music does not depend on them.
    console.error(error)
    return { onMediaKey: () => {}, setNowPlaying: () => {} }
  }
}
