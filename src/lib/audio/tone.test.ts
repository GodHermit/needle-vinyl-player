import { describe, expect, it } from 'vitest'
import { BANDS, FLAT, TONE_PRESETS, highestBoost, parseTone, presetOf, toneResponse } from './tone'

const RATE = 48_000

describe('tone', () => {
  it('does nothing when flat', () => {
    for (const hertz of [20, 440, 15_000]) expect(toneResponse(FLAT, hertz, RATE)).toBeCloseTo(0)
    expect(highestBoost(FLAT, RATE)).toBeCloseTo(0)
  })

  it('raises the middle of a band by what was asked for, and hardly anything far away', () => {
    BANDS.forEach((band, i) => {
      const tone = FLAT.with(i, 6)
      expect(toneResponse(tone, band, RATE)).toBeCloseTo(6)
      expect(toneResponse(tone, band > 1000 ? 55 : 12_000, RATE)).toBeLessThan(0.5)
    })
  })

  it('knows that neighbouring bands add up', () => {
    expect(highestBoost(FLAT.with(0, 6).with(1, 6), RATE)).toBeGreaterThan(7)
    expect(highestBoost(FLAT.with(0, -6).with(1, -6), RATE)).toBeCloseTo(0)
  })

  it('ignores bands the sample rate cannot carry', () => {
    expect(highestBoost(FLAT.with(9, 12), 16_000)).toBe(0)
  })

  it('recognises every preset', () => {
    for (const [name, tone] of Object.entries(TONE_PRESETS)) expect(presetOf([...tone])).toBe(name)
    expect(presetOf(FLAT.with(0, 1))).toBeNull()
  })

  it.each([[null], ['flat'], [[1, 2]], [FLAT.with(5, 13)], [[...FLAT.slice(1), null]]])('rejects %j', (saved) => {
    expect(parseTone(saved)).toBeNull()
  })
})
