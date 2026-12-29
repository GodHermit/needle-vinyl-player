import { create } from 'zustand'
import type { AudioDevice, RememberedDevice } from '../lib/audio/devices'

/** What the user calls a device, and the icon they gave it. */
export interface Look {
  /** As typed; '' keeps the device's own name. */
  name: string
  /** null keeps the icon Needle picks. */
  icon: string | null
}

/** `shared`: another device had the same own name, so that name does not lead back to this one. */
export type SavedLook = RememberedDevice & Look & { shared?: boolean }

const KEY = 'needle-devices'

function isSavedLook(value: unknown): value is SavedLook {
  if (typeof value !== 'object' || value === null) return false
  const { id, label, name, icon } = value as Record<string, unknown>
  return (
    typeof id === 'string' &&
    typeof label === 'string' &&
    typeof name === 'string' &&
    (icon === null || typeof icon === 'string')
  )
}

export function loadLooks(): SavedLook[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter(isSavedLook) : []
  } catch {
    return []
  }
}

export const useLooks = create<SavedLook[]>()(loadLooks)

// Another window changed a name.
window.addEventListener('storage', () => useLooks.setState(loadLooks(), true))

/**
 * The look of a device: by id, or else by the device's own name, because ids can change (another
 * USB port). A name that several devices or looks have proves nothing.
 */
export function findLook(
  device: RememberedDevice,
  devices: RememberedDevice[],
  looks: SavedLook[],
): SavedLook | undefined {
  const own = looks.find((look) => look.id === device.id)
  if (own || devices.some((d) => d.id !== device.id && d.label === device.label)) return own
  const sameLabel = looks.filter((look) => look.label === device.label)
  return sameLabel.length === 1 && !sameLabel[0].shared ? sameLabel[0] : undefined
}

/** The devices under the names the user gave them. */
export function withNames(devices: AudioDevice[], looks: SavedLook[]): AudioDevice[] {
  return devices.map((device) => {
    const name = findLook(device, devices, looks)?.name.trim()
    return name ? { ...device, label: name } : device
  })
}

/** An empty name without an icon gives the device its own look back. */
export function setLook({ id, label }: RememberedDevice, devices: RememberedDevice[], look: Look): void {
  const looks = useLooks.getState()
  const previous = findLook({ id, label }, devices, looks)
  const others = looks.filter((other) => other !== previous)
  const plain = look.name.trim() === '' && look.icon === null
  const shared = previous?.shared || devices.some((d) => d.id !== id && d.label === label)
  const next = plain ? others : [...others, { id, label, name: look.name, icon: look.icon, shared }]
  useLooks.setState(next, true)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Private windows may refuse storage; the names then last until the page is closed.
  }
}
