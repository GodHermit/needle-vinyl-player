import { describe, expect, it } from 'vitest'
import { BUFFER_SECONDS } from './constants'
import type { BufferSize } from './constants'
import type { RingBuffer } from './ring-buffer'

const RATE = 48000
const BLOCK = 128
const CHUNK = 480
const QUIET = 0.001 // -60 dBFS

type Signal = (frame: number) => number
type PublicPart = Pick<RingBuffer, keyof RingBuffer>

/** Loud, never repeating within a second, and exactly representable as a float. */
const loud: Signal = (n) => ((n % 32768) + 1) / 65536 + 0.25

/** Feeds a buffer from one endless signal; the right channel is the left one negated. */
class Source {
  frame = 0
  readonly buffer: PublicPart
  signal: Signal

  constructor(buffer: PublicPart, signal: Signal = loud) {
    this.buffer = buffer
    this.signal = signal
  }

  write(frames = CHUNK) {
    const planar = new Float32Array(frames * 2)
    for (let i = 0; i < frames; i++) {
      planar[i] = this.signal(this.frame + i)
      planar[frames + i] = -planar[i]
    }
    this.frame += frames
    this.buffer.write(planar)
  }
}

function read(buffer: PublicPart, frames = BLOCK) {
  const left = new Float32Array(frames)
  const right = new Float32Array(frames)
  buffer.read(left, right)
  return { left, right }
}

function readMany(buffer: PublicPart, blocks: number): number[] {
  const samples: number[] = []
  for (let i = 0; i < blocks; i++) samples.push(...read(buffer).left)
  return samples
}

const biggestStep = (samples: number[]) =>
  samples.reduce((max, s, i) => (i === 0 ? 0 : Math.max(max, Math.abs(s - samples[i - 1]))), 0)

/** What every ring buffer must do: this one, and the one in C++ of the Mac app (desktop/native/core/ring_buffer.hpp). */
export const describeRingBuffer = (Buffer: new (sampleRate: number, targetSeconds: number) => PublicPart) =>
  describe('RingBuffer', () => {
    /** A filled buffer whose start fade is over. */
    function playing(signal: Signal = loud) {
      const buffer = new Buffer(RATE, BUFFER_SECONDS.normal)
      const source = new Source(buffer, signal)
      while (buffer.fill < buffer.target) source.write()
      readMany(buffer, 3)
      return { buffer, source }
    }

    it('stays silent until the target amount is waiting, then fades in', () => {
      const buffer = new Buffer(RATE, BUFFER_SECONDS.normal)
      const source = new Source(buffer, () => 0.5)
      while (buffer.fill + CHUNK < buffer.target) source.write()
      expect(read(buffer).left.every((s) => s === 0)).toBe(true)
      expect(buffer.buffering).toBe(true)
      expect(buffer.fill).toBe(buffer.target - CHUNK)

      source.write()
      const samples = readMany(buffer, 3)
      expect(buffer.buffering).toBe(false)
      expect(samples[0]).toBeGreaterThan(0)
      expect(samples[0]).toBeLessThan(0.01)
      expect(biggestStep(samples)).toBeLessThan(0.01)
      expect(samples.at(-1)).toBe(0.5)
    })

    it('passes samples through bit-identical, also when the ring wraps around', () => {
      const { buffer, source } = playing()
      let next = 3 * BLOCK
      while (next < 5 * buffer.capacity) {
        source.write()
        while (buffer.fill > buffer.target) {
          const { left, right } = read(buffer)
          for (let j = 0; j < BLOCK; j++, next++) {
            if (left[j] !== Math.fround(loud(next)) || right[j] !== -left[j]) {
              throw new Error(`frame ${next}: ${left[j]} / ${right[j]}`)
            }
          }
        }
      }
      expect(next).toBeGreaterThan(4 * buffer.capacity)
      expect([buffer.underruns, buffer.overflows, buffer.recentres]).toEqual([0, 0, 0])
    })

    it('starts exactly at the target when more is already waiting', () => {
      const buffer = new Buffer(RATE, BUFFER_SECONDS.normal)
      const source = new Source(buffer)
      source.write(1.5 * buffer.target)
      read(buffer)
      expect(buffer.fill).toBe(buffer.target - BLOCK)
      expect(buffer.overflows).toBe(0)
    })

    it('fades out at an underrun, refills and fades back in', () => {
      const { buffer, source } = playing(() => 0.5)
      const samples = readMany(buffer, Math.ceil(buffer.fill / BLOCK) + 5)
      expect(buffer.underruns).toBe(1)
      expect(buffer.lowestFill).toBe(buffer.fill)
      expect(samples.at(-1)).toBe(0)
      expect(biggestStep(samples)).toBeLessThan(0.01)

      // Not enough yet: still silent, and not counted again.
      source.write()
      expect(read(buffer).left.every((s) => s === 0)).toBe(true)
      while (buffer.fill < buffer.target) source.write()
      const back = readMany(buffer, 3)
      expect(biggestStep([0, ...back])).toBeLessThan(0.01)
      expect(back.at(-1)).toBe(0.5)
      expect(buffer.underruns).toBe(1)
    })

    it('loses no audio at an underrun: it continues where it faded out', () => {
      const { buffer, source } = playing()
      readMany(buffer, Math.ceil(buffer.fill / BLOCK) + 5)
      const resumeAt = source.frame - buffer.fill
      while (buffer.fill < buffer.target) source.write()
      const samples = readMany(buffer, 3)
      expect(samples[300]).toBe(Math.fround(loud(resumeAt + 300)))
    })

    it('drops the oldest audio back to the target on overflow, with a crossfade', () => {
      // A slow ramp: any jump without a crossfade shows as a step.
      const { buffer, source } = playing((n) => 0.1 + n / 480000)
      const before = readMany(buffer, 1)
      while (buffer.overflows === 0) source.write()
      expect(buffer.fill).toBe(buffer.target)
      const samples = readMany(buffer, 5)
      expect(biggestStep([before.at(-1)!, ...samples])).toBeLessThan(0.001)
      expect(samples.at(-1)).toBe(Math.fround(0.1 + (source.frame - buffer.fill - 1) / 480000))
      expect(buffer.overflows).toBe(1)
    })

    it('keeps a crossfade smooth when another overflow interrupts it', () => {
      const { buffer, source } = playing((n) => 0.1 + n / 480000)
      const samples = readMany(buffer, 1)
      while (buffer.overflows === 0) source.write()
      samples.push(...readMany(buffer, 1))
      while (buffer.overflows === 1) source.write()
      samples.push(...readMany(buffer, 5))
      expect(biggestStep(samples)).toBeLessThan(0.002)
    })

    it('accepts a chunk longer than the whole buffer', () => {
      const { buffer, source } = playing()
      source.write(3 * buffer.capacity)
      expect(buffer.fill).toBeLessThanOrEqual(buffer.capacity)
      readMany(buffer, 8)
      const { left } = read(buffer)
      expect(left[0]).toBe(Math.fround(loud(source.frame - buffer.fill - BLOCK)))
    })

    /** Plays `seconds` with the fill held steady `offset` frames away from the target. */
    function hold(buffer: PublicPart, source: Source, seconds: number, offset: number): number[] {
      const samples: number[] = []
      const end = source.frame + seconds * RATE
      while (source.frame < end) {
        while (buffer.fill < buffer.target + offset) source.write()
        samples.push(...read(buffer).left)
        if (buffer.recentres > 0) break
      }
      return samples
    }

    it.each([
      ['too full', 0.2 * RATE],
      ['too empty', -0.2 * RATE],
    ])('re-centres a buffer that is %s after 2 s of quiet', (_name, offset) => {
      const { buffer, source } = playing()
      if (offset < 0) readMany(buffer, Math.round(-offset / BLOCK))
      hold(buffer, source, 1, offset)
      expect(buffer.recentres).toBe(0)

      const quietFrom = source.frame
      source.signal = (n) => QUIET * Math.sin(n / 50)
      const samples = hold(buffer, source, 5, offset)
      expect(buffer.recentres).toBe(1)
      expect(source.frame - quietFrom).toBeGreaterThanOrEqual(2 * RATE)
      expect(source.frame - quietFrom).toBeLessThan(2.1 * RATE)
      expect(Math.abs(buffer.fill - buffer.target)).toBeLessThanOrEqual(CHUNK)
      expect(biggestStep([...samples.slice(-BLOCK), ...readMany(buffer, 5)])).toBeLessThan(QUIET / 10)
      expect([buffer.underruns, buffer.overflows]).toEqual([0, 0])
    })

    it('does not re-centre during music, or when the fill is close enough', () => {
      const music = playing()
      hold(music.buffer, music.source, 5, 0.2 * RATE)
      expect(music.buffer.recentres).toBe(0)

      const quiet = playing(() => QUIET)
      hold(quiet.buffer, quiet.source, 5, 0.01 * RATE)
      expect(quiet.buffer.recentres).toBe(0)
    })

    it.each([128, 1024, 4096, 8192])(
      'settles during a long quiet passage when the output reads %d frames at a time',
      (burst) => {
        const { buffer, source } = playing(() => QUIET)
        const start = source.frame
        for (let played = 0; played < 60 * RATE; played += burst) {
          while (source.frame - start < played) source.write()
          readMany(buffer, burst / BLOCK)
        }
        // One correction for the burst size is fine; repeating it is not.
        expect(buffer.recentres).toBeLessThanOrEqual(1)
        expect([buffer.underruns, buffer.overflows]).toEqual([0, 0])
      },
    )

    it('remembers how low and how high the fill went', () => {
      const { buffer, source } = playing()
      buffer.resetExtremes()
      const before = buffer.fill
      readMany(buffer, 10)
      for (let i = 0; i < 5; i++) source.write()
      expect(buffer.lowestFill).toBe(before - 10 * BLOCK)
      expect(buffer.highestFill).toBe(before - 10 * BLOCK + 5 * CHUNK)
    })

    it('is silent while held, and starts from the target after release without counting an overflow', () => {
      const { buffer, source } = playing()
      buffer.hold()
      source.write(2.5 * buffer.capacity)
      expect(read(buffer).left.every((s) => s === 0)).toBe(true)
      buffer.release()
      expect(read(buffer).left.some((s) => s !== 0)).toBe(true)
      expect(buffer.fill).toBe(buffer.target - BLOCK)
      expect([buffer.underruns, buffer.overflows]).toEqual([0, 0])
    })

    it('waits for more audio when the target grows, and loses none', () => {
      const { buffer, source } = playing()
      buffer.setTarget(1.5)
      const fading = readMany(buffer, 3)
      expect(fading.at(-1)).toBe(0)
      expect(buffer.buffering).toBe(true)
      const resumeAt = source.frame - buffer.fill
      while (buffer.fill < buffer.target) source.write()
      expect(readMany(buffer, 3)[300]).toBe(Math.fround(loud(resumeAt + 300)))
      expect(buffer.target).toBe(1.5 * RATE)
      expect([buffer.underruns, buffer.overflows, buffer.recentres]).toEqual([0, 0, 0])
    })

    it('skips ahead with a crossfade when the target shrinks', () => {
      const { buffer } = playing((n) => 0.1 + n / 480000)
      const samples = readMany(buffer, 1)
      buffer.setTarget(0.3)
      expect(buffer.fill).toBe(0.3 * RATE)
      samples.push(...readMany(buffer, 5))
      expect(biggestStep(samples)).toBeLessThan(0.001)
      expect([buffer.underruns, buffer.overflows, buffer.recentres]).toEqual([0, 0, 0])
    })

    it('plays on without a gap when it already holds less than a smaller target', () => {
      const { buffer } = playing(() => 0.5)
      while (buffer.fill > 0.25 * RATE) read(buffer)
      buffer.setTarget(0.3)
      expect(readMany(buffer, 5).every((s) => s === 0.5)).toBe(true)
    })

    it('takes a new target while it is still filling or held', () => {
      const buffer = new Buffer(RATE, 0.3)
      const source = new Source(buffer)
      source.write(0.2 * RATE)
      buffer.setTarget(0.6)
      source.write(0.2 * RATE)
      expect(read(buffer).left.every((s) => s === 0)).toBe(true)
      buffer.setTarget(0.3)
      read(buffer)
      expect(buffer.fill).toBe(0.3 * RATE - BLOCK)
    })

    /** A 25-minute side without a quiet moment, written and read by clocks that are `ppm` apart. */
    function playSide(size: BufferSize, ppm: number) {
      const rate = 44100
      const buffer = new Buffer(rate, BUFFER_SECONDS[size])
      const chunk = new Float32Array(441 * 2).fill(0.5)
      const left = new Float32Array(BLOCK)
      const right = new Float32Array(BLOCK)
      const inputRate = rate * (1 + ppm / 1e6)
      let written = 0
      for (let played = 0; played < 25 * 60 * rate; played += BLOCK) {
        const due = (played / rate) * inputRate
        while (written + 441 <= due) {
          buffer.write(chunk)
          written += 441
        }
        buffer.read(left, right)
      }
      return { buffer, driftMs: ((buffer.fill - buffer.target) / rate) * 1000 }
    }

    const sizes: BufferSize[] = ['short', 'normal', 'long']
    const drifts = sizes.flatMap((size) => [100, -100].map((ppm) => [size, ppm] as const))

    it.each(drifts)('with the %s buffer survives a 25-minute side, clocks %d ppm apart', (size, ppm) => {
      const { buffer, driftMs } = playSide(size, ppm)
      expect([buffer.underruns, buffer.overflows, buffer.recentres]).toEqual([0, 0, 0])
      expect(Math.sign(driftMs)).toBe(Math.sign(ppm))
      expect(Math.abs(driftMs)).toBeGreaterThan(130)
      expect(Math.abs(driftMs)).toBeLessThan(170)
    }, 60_000)

    it('with the tiny buffer runs empty once if the turntable is slower, and goes on', () => {
      const { buffer } = playSide('tiny', -100)
      expect([buffer.underruns, buffer.overflows]).toEqual([1, 0])
      expect(buffer.buffering).toBe(false)
      expect(playSide('tiny', 100).buffer.underruns).toBe(0)
    }, 60_000)
  })
