import { beforeEach, describe, expect, it } from 'vitest'
import { FLAT, TONE_PRESETS } from '../lib/audio/tone'
import { loadSettings, saveSettings } from './persistence'

const DEFAULTS = { input: null, output: null, volume: 100, tone: FLAT, customTone: null, buffer: 'normal' }

describe('settings', () => {
  beforeEach(() => localStorage.clear())

  it('come back as they were saved', () => {
    const settings = {
      input: { id: 'usb', label: 'USB Audio CODEC' },
      output: { id: 'pods', label: 'AirPods Pro' },
      volume: 35,
      tone: TONE_PRESETS.warm,
      customTone: FLAT.with(9, -12),
      buffer: 'short' as const,
    }
    saveSettings(settings, 'browser')
    expect(loadSettings('browser')).toEqual(settings)
  })

  it('of the first releases can still be read', () => {
    const saved =
      '{"input":{"id":"usb","label":"USB"},"output":{"id":"pods","label":"AirPods"},"volume":40,"tone":[5,5,3,1,0,0,0,0,0,0],"customTone":null,"buffer":"off"}'
    localStorage.setItem('needle', saved)
    expect(loadSettings('browser')).toEqual(JSON.parse(saved))
  })

  it('keep the devices of each engine apart, and share the rest', () => {
    const speakers = { id: 'speakers', label: 'Speakers' }
    const pods = { id: 'pods', label: 'AirPods Pro' }
    saveSettings({ ...DEFAULTS, output: speakers, buffer: 'normal' }, 'browser')
    expect(loadSettings('native').output).toBeNull()

    saveSettings({ ...DEFAULTS, output: pods, volume: 20, buffer: 'normal' }, 'native')
    expect(loadSettings('native')).toMatchObject({ output: pods, volume: 20 })
    expect(loadSettings('browser')).toMatchObject({ output: speakers, volume: 20 })
  })

  it.each(['', 'null', '{oops', '[]', '{"input":{"id":1},"output":"x","volume":900,"tone":[1,2],"customTone":[0,0,0,0,0,0,0,0,0,13],"buffer":"toString"}'])(
    'fall back to the defaults for %j',
    (saved) => {
      localStorage.setItem('needle', saved)
      expect(loadSettings('browser')).toEqual(DEFAULTS)
      expect(loadSettings('native')).toEqual(DEFAULTS)
    },
  )
})
