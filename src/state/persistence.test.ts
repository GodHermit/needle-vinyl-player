import { beforeEach, describe, expect, it } from 'vitest'
import { loadSettings, saveSettings } from './persistence'

const DEFAULTS = { input: null, output: null, volume: 100, tone: [0, 0, 0, 0, 0, 0], customTone: null, buffer: 'normal' }

describe('settings', () => {
  beforeEach(() => localStorage.clear())

  it('come back as they were saved', () => {
    const settings = {
      input: { id: 'usb', label: 'USB Audio CODEC' },
      output: { id: 'pods', label: 'AirPods Pro' },
      volume: 35,
      tone: [3, 3, 1, 0, -2, -3],
      customTone: [1, 0, 0, 0, 0, -12],
      buffer: 'short' as const,
    }
    saveSettings(settings)
    expect(loadSettings()).toEqual(settings)
  })

  it.each(['', 'null', '{oops', '[]', '{"input":{"id":1},"output":"x","volume":900,"tone":[1,2],"customTone":[0,0,0,0,0,13],"buffer":"toString"}'])(
    'fall back to the defaults for %j',
    (saved) => {
      localStorage.setItem('needle', saved)
      expect(loadSettings()).toEqual(DEFAULTS)
    },
  )
})
