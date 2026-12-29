import { describe, expect, it } from 'vitest'
import {
  displayName,
  splitName,
  findDevice,
  inputKind,
  listInputs,
  listOutputs,
  mayFeedBack,
  preselectInput,
  systemOutputLabel,
} from './devices'
import type { DeviceInfo } from './devices'

const info = (kind: MediaDeviceKind, deviceId: string, label: string): DeviceInfo => ({ kind, deviceId, label })

const MAC: DeviceInfo[] = [
  info('audioinput', 'default', 'Default - USB Audio CODEC (08bb:2902)'),
  info('audioinput', 'mac', 'MacBook Pro Microphone (Built-in)'),
  info('audioinput', 'pods', 'AirPods Pro (Bluetooth)'),
  info('audioinput', 'usb', 'USB Audio CODEC (08bb:2902)'),
  info('audiooutput', 'default', 'Default - MacBook Pro Speakers (Built-in)'),
  info('audiooutput', 'speakers', 'MacBook Pro Speakers (Built-in)'),
  info('audiooutput', 'pods-out', 'AirPods Pro (Bluetooth)'),
]

describe('inputs', () => {
  it.each([
    ['USB Audio CODEC (08bb:2902)', 'turntable'],
    ['USB AUDIO  CODEC', 'turntable'],
    ['MacBook Pro Microphone (Built-in)', 'microphone'],
    ['Мікрофон MacBook Pro (Built-in)', 'microphone'],
    ['Oleh’s iPhone Microphone', 'microphone'],
    ['AirPods Pro (Bluetooth)', 'bluetooth'],
    ['Навушники Bluetooth', 'bluetooth'],
    ['Scarlett 2i2 USB', 'other'],
  ])('%s is %s', (label, kind) => expect(inputKind(label)).toBe(kind))

  it('shows names without USB ids', () => {
    expect(displayName('USB AUDIO  CODEC (08bb:29c0)')).toBe('USB AUDIO CODEC')
    expect(displayName('EMBERTON II (Bluetooth)')).toBe('EMBERTON II (Bluetooth)')
  })

  it('lists every real input once', () => {
    expect(listInputs(MAC).map((d) => d.id)).toEqual(['mac', 'pods', 'usb'])
  })

  it('preselects the turntable', () => {
    expect(preselectInput(listInputs(MAC), null)?.id).toBe('usb')
  })

  it('never preselects a microphone, even a remembered one', () => {
    const microphones = listInputs(MAC).filter((d) => d.id !== 'usb')
    expect(preselectInput(microphones, null)).toBeNull()
    expect(preselectInput(microphones, { id: 'pods', label: 'AirPods Pro (Bluetooth)' })).toBeNull()
  })

  it('prefers the remembered input, also when the browser changed its id', () => {
    const inputs = listInputs([...MAC, info('audioinput', 'sc', 'Scarlett 2i2 USB')])
    expect(preselectInput(inputs, { id: 'sc', label: 'Scarlett 2i2 USB' })?.id).toBe('sc')
    expect(preselectInput(inputs, { id: 'old', label: 'Scarlett 2i2 USB' })?.id).toBe('sc')
    expect(preselectInput(inputs, { id: 'gone', label: 'Gone' })?.id).toBe('usb')
  })

  it('does not guess between two devices with the same name', () => {
    const twins = listOutputs([info('audiooutput', 'a', 'LG HDR 4K'), info('audiooutput', 'b', 'LG HDR 4K')], true)
    expect(findDevice(twins, { id: 'b', label: 'LG HDR 4K' })?.id).toBe('b')
    expect(findDevice(twins, { id: 'old', label: 'LG HDR 4K' })).toBeNull()
  })
})

describe('outputs', () => {
  it('puts the system default first', () => {
    expect(listOutputs(MAC, true).map((d) => d.id)).toEqual(['default', 'speakers', 'pods-out'])
  })

  it('offers only the system default when outputs cannot be chosen', () => {
    expect(listOutputs(MAC, false).map((d) => d.id)).toEqual(['default'])
  })

  it('knows what the system default is', () => {
    expect(systemOutputLabel(MAC)).toBe('MacBook Pro Speakers (Built-in)')
    expect(systemOutputLabel([])).toBeNull()
  })
})

describe('feedback', () => {
  it('is possible only from a microphone to something other than headphones', () => {
    expect(mayFeedBack('MacBook Pro Microphone (Built-in)', 'MacBook Pro Speakers (Built-in)')).toBe(true)
    expect(mayFeedBack('MacBook Pro Microphone (Built-in)', 'System default')).toBe(true)
    expect(mayFeedBack('MacBook Pro Microphone (Built-in)', 'AirPods Pro (Bluetooth)')).toBe(false)
    expect(mayFeedBack('USB Audio CODEC', 'MacBook Pro Speakers (Built-in)')).toBe(false)
  })
})

describe('splitName', () => {
  it('separates the kind of device from its name', () => {
    expect(splitName('AirPods Pro (Bluetooth)')).toEqual({ name: 'AirPods Pro', kind: 'Bluetooth' })
    expect(splitName('MacBook Pro Speakers (Built-in)')).toEqual({ name: 'MacBook Pro Speakers', kind: 'Built-in' })
    expect(splitName('USB  DAC (1234:abcd)')).toEqual({ name: 'USB DAC', kind: null })
    expect(splitName('Desk (left)')).toEqual({ name: 'Desk (left)', kind: null })
  })
})
