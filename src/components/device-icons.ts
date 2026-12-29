import {
  BedDoubleIcon,
  BoomBoxIcon,
  CableIcon,
  EarbudsIcon,
  HeadphonesIcon,
  LaptopIcon,
  MonitorIcon,
  ProjectorIcon,
  SofaIcon,
  SpeakerIcon,
  TurntableIcon,
  TvIcon,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { isHeadphones, splitName } from '../lib/audio/devices'

/** The icons a device can have. The keys are saved, so they must not change. */
export const DEVICE_ICONS = {
  speaker: { Icon: SpeakerIcon, name: 'Speaker' },
  portable: { Icon: BoomBoxIcon, name: 'Portable speaker' },
  headphones: { Icon: HeadphonesIcon, name: 'Headphones' },
  earbuds: { Icon: EarbudsIcon, name: 'Earbuds' },
  laptop: { Icon: LaptopIcon, name: 'Laptop' },
  monitor: { Icon: MonitorIcon, name: 'Monitor' },
  tv: { Icon: TvIcon, name: 'TV' },
  projector: { Icon: ProjectorIcon, name: 'Projector' },
  turntable: { Icon: TurntableIcon, name: 'Turntable' },
  cable: { Icon: CableIcon, name: 'Cable' },
  sofa: { Icon: SofaIcon, name: 'Living room' },
  bed: { Icon: BedDoubleIcon, name: 'Bedroom' },
} satisfies Record<string, { Icon: LucideIcon; name: string }>

export type DeviceIcon = keyof typeof DEVICE_ICONS

export const isDeviceIcon = (name: string | null | undefined): name is DeviceIcon =>
  typeof name === 'string' && Object.hasOwn(DEVICE_ICONS, name)

/** The icon a device gets by itself. */
export function guessIcon(label: string): DeviceIcon {
  if (isHeadphones(label)) return /buds|earpods|airpods(?! max)/i.test(label) ? 'earbuds' : 'headphones'
  if (/macbook/i.test(label)) return 'laptop'
  const { kind } = splitName(label)
  return kind && /hdmi|displayport/i.test(kind) ? 'monitor' : 'speaker'
}
