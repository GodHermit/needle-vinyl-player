import { describe, expect, it } from 'vitest'
import { LossDetector } from './loss-detector'
import { SignalMonitor } from './signal-monitor'

const BLOCK_US = 10_000

function lostBlocks(timestamps: number[]): number {
  const detector = new LossDetector()
  return timestamps.reduce((sum, t) => sum + detector.push(t, BLOCK_US), 0)
}

const steady = (count: number, from = 0) => Array.from({ length: count }, (_, i) => from + i * BLOCK_US)

describe('LossDetector', () => {
  it('counts blocks missing from the timeline', () => {
    expect(lostBlocks([...steady(50), ...steady(50, 53 * BLOCK_US)])).toBe(3)
    expect(lostBlocks([...steady(50), ...steady(50, 51 * BLOCK_US), ...steady(50, 105 * BLOCK_US)])).toBe(5)
  })

  it('ignores jitter, single late blocks and clock drift', () => {
    expect(lostBlocks(steady(500).map((t, i) => t + (i % 7) * 600))).toBe(0)
    expect(lostBlocks(steady(500).map((t, i) => (i % 90 === 50 ? t + 25_000 : t)))).toBe(0)
    // 300 ppm for 25 minutes adds up to 450 ms.
    expect(lostBlocks(steady(150_000).map((t) => t * 1.0003))).toBe(0)
  })

  it('does not count a clock that jumps back', () => {
    expect(lostBlocks([...steady(50), ...steady(50, 20 * BLOCK_US)])).toBe(0)
  })
})

describe('SignalMonitor', () => {
  const run = (monitor: SignalMonitor, db: number, seconds: number) => {
    let kind = monitor.update(10 ** (db / 20), 0.04)
    for (let t = 0.04; t < seconds; t += 0.04) kind = monitor.update(10 ** (db / 20), 0.04)
    return kind
  }

  it('reports quiet after 2 s below -50 dBFS, and music at once', () => {
    const monitor = new SignalMonitor()
    expect(run(monitor, -12, 5)).toBe('normal')
    expect(run(monitor, -55, 1)).toBe('normal')
    expect(run(monitor, -55, 1.5)).toBe('quiet')
    expect(run(monitor, -12, 0.04)).toBe('normal')
  })

  it('reports a low signal after 20 s of faint sound, even if the needle thumped', () => {
    const monitor = new SignalMonitor()
    run(monitor, -20, 0.3)
    expect(run(monitor, -45, 15)).toBe('normal')
    expect(run(monitor, -45, 6)).toBe('low')
    expect(run(monitor, -12, 1.5)).toBe('normal')
  })

  it('never blames the switch once music was loud enough, or when nothing plays', () => {
    const played = new SignalMonitor()
    run(played, -12, 60)
    expect(run(played, -45, 60)).toBe('normal')
    expect(run(new SignalMonitor(), -75, 60)).toBe('quiet')
  })
})
