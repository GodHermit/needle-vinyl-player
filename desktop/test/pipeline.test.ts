import { describe, expect, it } from 'vitest'
import { BANDS, FLAT, TONE_PRESETS, highestBoost, toneResponse } from '../../src/lib/audio/tone'
import type { Pipeline, ToneSettings } from '../engine/addon'
import { toneSettings } from '../engine/session'
import { addon } from './addon'

const RATE = 48_000
const BLOCK = 480

const start = ({ rate = RATE, buffer = 0.1, tone = toneSettings(FLAT, rate) as ToneSettings, volume = 1 } = {}) => {
  const pipeline = new addon.Pipeline(rate, buffer, tone)
  pipeline.setVolume(volume)
  return pipeline
}

/** Feeds `sample(n, channel)` and returns what comes out, both channels one after the other. */
function play(pipeline: Pipeline, blocks: number, sample: (n: number, channel: number) => number, from = 0) {
  const heard = [new Float32Array(blocks * BLOCK), new Float32Array(blocks * BLOCK)]
  const block = new Float32Array(2 * BLOCK)
  for (let b = 0; b < blocks; b++) {
    const time = (from + b) * BLOCK
    for (let i = 0; i < BLOCK; i++) for (const c of [0, 1]) block[c * BLOCK + i] = sample(time + i, c)
    pipeline.input(block, time)
    pipeline.output(block, time)
    for (const c of [0, 1]) heard[c].set(block.subarray(c * BLOCK, (c + 1) * BLOCK), b * BLOCK)
  }
  return heard
}

const sine = (hertz: number, level = 0.1, rate = RATE) => (n: number) => level * Math.sin((2 * Math.PI * hertz * n) / rate)

/** Level of one frequency, in dB of full scale. */
function levelAt(samples: Float32Array, hertz: number, rate = RATE): number {
  let re = 0
  let im = 0
  samples.forEach((x, n) => {
    const window = 1 - Math.cos((2 * Math.PI * n) / samples.length)
    re += x * window * Math.cos((2 * Math.PI * hertz * n) / rate)
    im += x * window * Math.sin((2 * Math.PI * hertz * n) / rate)
  })
  return 20 * Math.log10((2 * Math.hypot(re, im)) / samples.length)
}

/** Any 16-bit or 24-bit sample a turntable could send, the same every time. */
const noise = (bits: number) => (n: number, c: number) => {
  const x = Math.sin(n * 12.9898 + c * 78.233) * 43_758.5453
  const full = 2 ** (bits - 1)
  return Math.floor((x - Math.floor(x)) * 2 * full - full) / full
}

describe('Flat at 100%', () => {
  it.each([16, 24])('leaves every %i-bit sample as it was', (bits) => {
    const source = noise(bits)
    const heard = play(start(), 500, source)
    // The buffer fills for 100 ms, then the start is faded in.
    const delay = 9 * BLOCK
    for (const c of [0, 1]) {
      let different = 0
      for (let n = 4 * RATE / 10; n < heard[c].length; n++) if (heard[c][n] !== source(n - delay, c)) different++
      expect(different).toBe(0)
    }
  })

  it('does so again after another sound and volume', () => {
    const pipeline = start()
    const source = noise(16)
    play(pipeline, 100, source)
    pipeline.setTone(toneSettings(TONE_PRESETS.bass, RATE))
    pipeline.setVolume(0.3)
    play(pipeline, 100, source, 100)
    pipeline.setTone(toneSettings(FLAT, RATE))
    pipeline.setVolume(1)
    play(pipeline, 10, source, 200)
    const heard = play(pipeline, 100, source, 210)
    const wrong = heard[0].findIndex((x, n) => x !== source(210 * BLOCK + n - 9 * BLOCK, 0))
    expect(wrong).toBe(-1)
  })
})

describe('the sound settings', () => {
  it.each([44_100, 48_000, 96_000])('change each band as the web version does, at %i Hz', (rate) => {
    for (const tone of [TONE_PRESETS.warm, TONE_PRESETS.crackle, TONE_PRESETS.low]) {
      for (const hertz of [...BANDS, 40, 780, 9000]) {
        const heard = play(start({ rate, tone: toneSettings(tone, rate) }), 200, sine(hertz, 0.1, rate))
        const change = levelAt(heard[0].subarray(100 * BLOCK), hertz, rate) + 20
        expect(change).toBeCloseTo(toneResponse(tone, hertz, rate) - highestBoost(tone, rate), 1)
      }
    }
  })

  it('never make full-scale music too loud', () => {
    for (const tone of Object.values(TONE_PRESETS)) {
      for (const hertz of BANDS) {
        const heard = play(start({ tone: toneSettings(tone, RATE) }), 200, sine(hertz, 1))
        expect(Math.max(...heard[0].subarray(100 * BLOCK))).toBeLessThan(1.01)
      }
    }
  })

  it('change without a jump', () => {
    const pipeline = start()
    const source = sine(100, 0.5)
    play(pipeline, 50, source)
    pipeline.setTone(toneSettings(TONE_PRESETS.bass, RATE))
    pipeline.setVolume(0.5)
    const heard = play(pipeline, 50, source, 50)[0]
    const steps = heard.map((x, n) => (n === 0 ? 0 : Math.abs(x - heard[n - 1])))
    // The steepest step of the wave itself is 0.0065.
    expect(Math.max(...steps)).toBeLessThan(0.008)
  })
})

describe('the picture', () => {
  it('shows level and frequency of each channel', () => {
    const pipeline = start()
    // In the middle of an entry, so that nothing falls between two.
    const hertz = (40 * RATE) / 4096
    play(pipeline, 100, (n, c) => sine(hertz, c === 0 ? 0.5 : 0.25)(n))
    const picture = pipeline.spectrum(0)
    expect(picture.hertz).toBe(RATE / 4096)
    expect(picture.left).toHaveLength(2048)
    // Half of the level is at the negative frequency, and the window takes 0.42 of it.
    const shown = (level: number) => 20 * Math.log10((level * 0.42) / 2)
    expect(picture.left[40]).toBeCloseTo(shown(0.5), 1)
    expect(picture.right[40]).toBeCloseTo(shown(0.25), 1)
    expect(picture.left[400]).toBeLessThan(-110)
  })

  it('is as late as the output', () => {
    const pipeline = start()
    play(pipeline, 100, sine(1000))
    play(pipeline, 50, () => 0, 100)
    const loudest = (delay: number) => Math.max(...pipeline.spectrum(delay).left)
    expect(loudest(0)).toBeLessThan(-100)
    expect(loudest(0.5)).toBeGreaterThan(-40)
  })
})

describe('the figures', () => {
  it('count blocks that never came, and gaps after Needle', () => {
    const pipeline = start()
    const source = sine(440, 0.5)
    play(pipeline, 100, source)
    const before = pipeline.stats()
    expect(before).toMatchObject({ lost: 0, dropouts: 0, inputs: 100, outputs: 100 })
    expect(before.left).toBeCloseTo(0.5, 2)
    expect(before.buffer).toMatchObject({ buffering: false, underruns: 0, overflows: 0 })
    // 30 ms are missing on both sides.
    play(pipeline, 10, source, 103)
    expect(pipeline.stats()).toMatchObject({ lost: 3, dropouts: 1 })
  })
})

describe('changing the output', () => {
  it('is silent until the buffer is full again, and forgets the old sound', () => {
    const pipeline = start()
    play(pipeline, 100, () => 0.5)
    pipeline.restart()
    // The new device has a sample clock of its own.
    const heard = play(pipeline, 100, () => 0.25, 5000)[0]
    expect(heard[0]).toBe(0)
    // At most what was still on its way in may be heard of the old sound; here that is nothing.
    expect(Math.max(...heard)).toBe(0.25)
    expect(pipeline.stats().dropouts).toBe(0)
  })
})

describe('many changes while the output stands still', () => {
  it('ends with the newest', () => {
    const pipeline = start()
    play(pipeline, 100, () => 0.5)
    for (let i = 0; i <= 1000; i++) {
      pipeline.setTone(toneSettings(TONE_PRESETS.bass, RATE))
      pipeline.setVolume(i / 2000)
    }
    pipeline.setTone(toneSettings(FLAT, RATE))
    const heard = play(pipeline, 50, () => 0.5, 100)[0]
    expect(heard.at(-1)).toBe(0.25)
  })
})

describe('an hour of music', () => {
  // The turntable and the output never agree on what a second is.
  it.each([200, -200])('has no gap when one clock is %i ppm off', (ppm) => {
    const pipeline = start({ buffer: 0.3 })
    const block = new Float32Array(2 * BLOCK)
    const music = new Float32Array(2 * BLOCK).fill(0.1)
    const pause = new Float32Array(2 * BLOCK)
    let written = 0
    let read = 0
    const end = 3600 * RATE
    while (written < end) {
      // Three seconds of silence between two songs, every five minutes.
      pipeline.input(written % (300 * RATE) > 297 * RATE ? pause : music, written)
      written += BLOCK
      while (read < written * (1 + ppm / 1e6)) {
        pipeline.output(block, read)
        read += BLOCK
      }
    }
    const { buffer, lost, dropouts } = pipeline.stats()
    expect({ lost, dropouts, underruns: buffer.underruns, overflows: buffer.overflows }).toEqual({
      lost: 0,
      dropouts: 0,
      underruns: 0,
      overflows: 0,
    })
    expect(buffer.recentres).toBeGreaterThan(5)
  })
})
