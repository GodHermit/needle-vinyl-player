import { expect, it } from 'vitest'
import { guessIcon, isDeviceIcon } from './device-icons'

it.each([
  ['AirPods (Bluetooth)', 'earbuds'],
  ['AirPods Max (Bluetooth)', 'headphones'],
  ['External Headphones (Built-in)', 'headphones'],
  ['MacBook Pro Speakers (Built-in)', 'laptop'],
  ['VG27AQ1A (HDMI)', 'monitor'],
  ['EMBERTON II (Bluetooth)', 'speaker'],
  ['USB AUDIO  CODEC (08bb:29c0)', 'speaker'],
])('picks an icon for %s', (label, icon) => {
  expect(guessIcon(label)).toBe(icon)
})

it('accepts only icons it has', () => {
  expect(['tv', 'toString', '', null].map(isDeviceIcon)).toEqual([true, false, false, false])
})
