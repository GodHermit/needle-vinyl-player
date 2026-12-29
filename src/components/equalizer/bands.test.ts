import { describe, expect, it } from 'vitest'
import { Bar, Reference, bandEdges, loudness, placeOf } from './bands'

const HERTZ = 48000 / 4096
const silence = () => new Float32Array(2048).fill(Number.NEGATIVE_INFINITY)

/** A spectrum with one tone in it. */
const tone = (frequency: number, db = -10) => {
  const spectrum = new Float32Array(2048).fill(-100)
  spectrum[Math.round(frequency / HERTZ)] = db
  return spectrum
}

const loudestBand = (spectrum: Float32Array, count = 68) => {
  const edges = bandEdges(count)
  const levels = edges.slice(1).map((to, i) => loudness(spectrum, HERTZ, edges[i], to))
  return levels.indexOf(Math.max(...levels))
}

describe('bands', () => {
  it('cover 40 Hz to 16 kHz in equal musical steps', () => {
    const edges = bandEdges(10)
    expect(edges).toHaveLength(11)
    expect(edges[0]).toBe(40)
    expect(edges[10]).toBeCloseTo(16000)
    expect(edges[1] / edges[0]).toBeCloseTo(edges[10] / edges[9])
  })

  it('show bass on the left and treble on the right', () => {
    const places = [60, 250, 1000, 4000, 12000].map((frequency) => loudestBand(tone(frequency)))
    expect(places).toEqual([...places].sort((a, b) => a - b))
    expect(places[0]).toBeLessThan(10)
    expect(places[4]).toBeGreaterThan(60)
  })

  it('stand where a fader for their frequency is put', () => {
    for (const frequency of [170, 1500, 13_000]) {
      expect(Math.abs(loudestBand(tone(frequency)) + 0.5 - placeOf(frequency) * 68)).toBeLessThan(1)
    }
  })

  it('miss no tone, however wide the bands are', () => {
    for (let frequency = 50; frequency < 15500; frequency *= 1.07) {
      const edges = bandEdges(22)
      const highest = Math.max(...edges.slice(1).map((to, i) => loudness(tone(frequency), HERTZ, edges[i], to)))
      expect(highest).toBeGreaterThan(-30)
    }
  })

  it('survive silence and sample rates without the highest notes', () => {
    expect(loudness(silence(), HERTZ, 40, 44)).toBeLessThan(-150)
    expect(loudness(new Float32Array(2048).fill(-50), 22050 / 4096, 14000, 16000)).toBeGreaterThan(-60)
  })
})

describe('Reference', () => {
  const after = (db: number, seconds: number) => {
    const reference = new Reference()
    for (let t = 0; t < seconds; t += 1 / 60) reference.follow(db, 1 / 60)
    return reference
  }

  it('gives loud and soft records the same height', () => {
    expect(after(-10, 3).height(-10)).toBeCloseTo(0.85, 2)
    expect(after(-35, 3).height(-35)).toBeCloseTo(0.85, 2)
  })

  it('keeps a soft passage soft, and surface noise low', () => {
    const reference = after(-10, 3)
    reference.follow(-30, 1)
    expect(reference.height(-30)).toBeLessThan(0.45)
    expect(after(-80, 60).height(-80)).toBeLessThan(0.15)
  })

  it('finds the scale at once when the music starts', () => {
    const reference = after(-15, 0.01)
    expect(reference.height(-15)).toBeCloseTo(0.85)
    expect(reference.height(-35)).toBeLessThan(0.4)
  })

  it('rises gradually when the music gets louder', () => {
    const reference = after(-30, 1)
    reference.follow(-10, 1 / 60)
    expect(reference.height(-30)).toBeGreaterThan(0.75)
    expect(reference.height(-30)).toBeLessThan(0.85)
  })

  it('never leaves the box', () => {
    const reference = after(-40, 3)
    expect(reference.height(0)).toBe(1)
    expect(reference.height(Number.NEGATIVE_INFINITY)).toBe(0)
  })
})

describe('Bar', () => {
  const run = (bar: Bar, target: number, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) bar.move(target, 1 / 60)
  }

  it('jumps up and sinks back', () => {
    const bar = new Bar()
    run(bar, 0.8, 0.1)
    expect(bar.level).toBeGreaterThan(0.75)
    run(bar, 0, 0.1)
    expect(bar.level).toBeGreaterThan(0.4)
    run(bar, 0, 0.5)
    expect(bar.level).toBe(0)
  })

  it('leaves its mark at the peak for a moment, then lets it fall', () => {
    const bar = new Bar()
    run(bar, 0.8, 0.2)
    const { peak } = bar
    run(bar, 0, 0.4)
    expect(bar.peak).toBe(peak)
    run(bar, 0, 2)
    expect(bar.peak).toBe(0)
  })
})
