import { systemPreferences } from 'electron'

/** The tests use a simulated turntable, and nobody is there to answer macOS. */
const pretend = process.env.NEEDLE_TEST !== undefined

export function microphone(): PermissionState {
  if (pretend) return 'granted'
  const status = systemPreferences.getMediaAccessStatus('microphone')
  if (status === 'granted') return 'granted'
  return status === 'denied' || status === 'restricted' ? 'denied' : 'prompt'
}

export const askForMicrophone = async (): Promise<boolean> =>
  pretend || (await systemPreferences.askForMediaAccess('microphone'))
