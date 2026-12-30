import type { DeviceInfo } from '../../src/lib/audio/devices'
import type { Hardware } from './addon'

/** What Chrome adds to the names, and what src/lib/audio/devices.ts knows how to read. */
const KINDS: Record<string, string> = {
  bltn: 'Built-in',
  blue: 'Bluetooth',
  blea: 'Bluetooth',
  'usb ': 'USB',
  hdmi: 'HDMI',
  dprt: 'DisplayPort',
  airp: 'AirPlay',
  virt: 'Virtual',
}

/** All devices the way a browser lists them. */
export function listDevices(hardware: Pick<Hardware, 'devices' | 'defaultOutput'>): DeviceInfo[] {
  const devices = hardware.devices()
  const labels = new Map(
    devices.map(({ uid, name, transport }) => [uid, KINDS[transport] ? `${name} (${KINDS[transport]})` : name]),
  )
  const systemOutput = hardware.defaultOutput()
  const systemLabel = labels.get(systemOutput)
  return [
    ...(systemLabel ? [{ kind: 'audiooutput', deviceId: 'default', label: `Default - ${systemLabel}` } as const] : []),
    ...devices.flatMap(({ uid, name, transport, input, output }): DeviceInfo[] => [
      // That a turntable is connected by USB goes without saying.
      ...(input ? [{ kind: 'audioinput', deviceId: uid, label: transport === 'usb ' ? name : labels.get(uid)! } as const] : []),
      ...(output ? [{ kind: 'audiooutput', deviceId: uid, label: labels.get(uid)! } as const] : []),
    ]),
  ]
}
