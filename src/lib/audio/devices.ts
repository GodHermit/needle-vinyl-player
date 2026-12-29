/** Id used for "follow the system" in the output list (Web Audio calls it ''). */
export const SYSTEM_DEFAULT = 'default'

export type InputKind = 'turntable' | 'microphone' | 'bluetooth' | 'other'

export interface AudioDevice {
  id: string
  label: string
  /** False for a remembered or lost device that is not plugged in right now. */
  connected: boolean
}

/** The part of MediaDeviceInfo we use. */
export type DeviceInfo = Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'label'>

export type RememberedDevice = Pick<AudioDevice, 'id' | 'label'>

// Chrome adds "(Built-in)" or "(Bluetooth)" to macOS device names, whatever the system language.
const BLUETOOTH = /airpods|bluetooth|beats|buds|hands-?free|headset/i
const MICROPHONE = /built-?in|macbook|imac|studio display|iphone|ipad|webcam|camera|facetime|micro?phone|\bmic\b|мікрофон/i
const TURNTABLE = /usb audio|codec/i
const HEADPHONES = /airpods|headphone|headset|earphone|earpods|buds|навушник/i

/** Chrome lists the default device twice more under these ids. */
const ALIASES = new Set(['default', 'communications', ''])

export function inputKind(label: string): InputKind {
  if (BLUETOOTH.test(label)) return 'bluetooth'
  if (MICROPHONE.test(label)) return 'microphone'
  if (TURNTABLE.test(label)) return 'turntable'
  return 'other'
}

export const isBluetooth = (label: string) => BLUETOOTH.test(label)

/** A name without the USB ids Chrome adds: "USB AUDIO  CODEC (08bb:29c0)" → "USB AUDIO CODEC". */
export const displayName = (label: string) =>
  label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)/i, '').replace(/\s+/g, ' ')

/** "AirPods Pro (Bluetooth)" → the name, and what kind of device it is when Chrome tells. */
export function splitName(label: string): { name: string; kind: string | null } {
  const name = displayName(label)
  const kind = /^(.+) \((Bluetooth|Built-in|Virtual|USB|HDMI|DisplayPort|AirPlay)\)$/i.exec(name)
  return kind ? { name: kind[1], kind: kind[2] } : { name, kind: null }
}

export const isHeadphones = (label: string) => HEADPHONES.test(label)

export function listInputs(devices: DeviceInfo[]): AudioDevice[] {
  return devices
    .filter((d) => d.kind === 'audioinput' && !ALIASES.has(d.deviceId))
    .map((d) => ({ id: d.deviceId, label: d.label || 'Unnamed input', connected: true }))
}

/** "System default" first, then the real outputs (none when the browser cannot choose one). */
export function listOutputs(devices: DeviceInfo[], canChoose: boolean): AudioDevice[] {
  const systemDefault = { id: SYSTEM_DEFAULT, label: 'System default', connected: true }
  if (!canChoose) return [systemDefault]
  const outputs = devices
    .filter((d) => d.kind === 'audiooutput' && !ALIASES.has(d.deviceId))
    .map((d) => ({ id: d.deviceId, label: d.label || 'Unnamed output', connected: true }))
  return [systemDefault, ...outputs]
}

/** The device "System default" currently means, when Chrome says so ("Default - AirPods Pro (Bluetooth)"). */
export function systemOutputLabel(devices: DeviceInfo[]): string | null {
  const alias = devices.find((d) => d.kind === 'audiooutput' && d.deviceId === 'default')
  return alias?.label.replace(/^.*? - /, '') || null
}

/**
 * Finds a device seen earlier: by id, or else by name, because ids can change (another USB port,
 * cleared site data). A name shared by two devices proves nothing.
 */
export function findDevice(devices: AudioDevice[], wanted: RememberedDevice): AudioDevice | null {
  const sameId = devices.find((d) => d.id === wanted.id)
  if (sameId) return sameId
  const sameName = devices.filter((d) => d.label === wanted.label)
  return sameName.length === 1 ? sameName[0] : null
}

/** The input to preselect: the remembered one, else a turntable. Never a microphone. */
export function preselectInput(
  inputs: AudioDevice[],
  remembered: RememberedDevice | null,
): AudioDevice | null {
  const allowed = inputs.filter((d) => !isMicrophone(d.label))
  return (
    (remembered && findDevice(allowed, remembered)) ??
    allowed.find((d) => inputKind(d.label) === 'turntable') ??
    null
  )
}

export function isMicrophone(label: string): boolean {
  const kind = inputKind(label)
  return kind === 'microphone' || kind === 'bluetooth'
}

/** A microphone that can hear the speakers it plays through will howl. */
export function mayFeedBack(inputLabel: string, outputLabel: string): boolean {
  return isMicrophone(inputLabel) && !isHeadphones(outputLabel)
}
