import type { DesktopBridge } from '../desktop-bridge'
import { browserEnvironment } from './browser'
import type { PlayerEnvironment } from './player'
import { AudioFailure } from './session'

/** In the Mac app macOS decides about the microphone, and there is no address bar to ask in. */
export function macAccess(
  bridge: Pick<DesktopBridge, 'microphone' | 'askForMicrophone'>,
): Pick<PlayerEnvironment, 'requestAccess' | 'queryAccess' | 'onAccessChange'> {
  let known: PermissionState | null = null
  const queryAccess = async () => (known = await bridge.microphone())
  return {
    queryAccess,
    async requestAccess() {
      if (!(await bridge.askForMicrophone())) throw new AudioFailure('permission')
      known = 'granted'
    },
    onAccessChange(listener) {
      // macOS does not tell. The user comes back from System Settings, so that is when to look.
      window.addEventListener('focus', () => {
        const before = known
        void queryAccess().then((access) => access !== before && listener())
      })
    },
  }
}

/** The Mac app with the audio engine of the browser it is built on. */
export const desktopEnvironment = (bridge: DesktopBridge): PlayerEnvironment => ({
  ...browserEnvironment(),
  ...macAccess(bridge),
})
