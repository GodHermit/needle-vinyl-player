import { describe, expect, it } from 'vitest'
import { DropoutMonitor } from './dropout-monitor'
import { LevelMeter, METER_LAMPS } from './level-meter'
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
    expect(run(monitor, -12, 0.12)).toBe('normal')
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

describe('SignalMonitor in special grooves', () => {
  const level = (db: number) => 10 ** (db / 20)

  it('stays quiet in the run-out groove, where the needle ticks once per turn', () => {
    const monitor = new SignalMonitor()
    for (let i = 0; i < 250; i++) monitor.update(level(-12), 0.04)
    const kinds = Array.from({ length: 1000 }, (_, i) => monitor.update(level(i % 45 === 0 ? -30 : -58), 0.04))
    expect(new Set(kinds.slice(60))).toEqual(new Set(['quiet']))
  })

  it('takes back the low signal warning when there is nothing to hear at all', () => {
    const monitor = new SignalMonitor()
    for (let i = 0; i < 600; i++) monitor.update(level(-55), 0.04)
    expect(monitor.update(level(-55), 0.04)).toBe('low')
    for (let i = 0; i < 60; i++) monitor.update(0, 0.04)
    expect(monitor.update(0, 0.04)).toBe('quiet')
    expect(monitor.update(level(-55), 0.04)).toBe('low')
  })
})

describe('DropoutMonitor', () => {
  /** Steps through seconds; the total grows by 4 at each given moment. */
  const watch = (moments: number[], seconds: number) => {
    const monitor = new DropoutMonitor()
    let total = 0
    return Array.from({ length: seconds }, (_, second) => {
      if (moments.includes(second)) total += 4
      return monitor.update(total, 1)
    })
  }

  it('reports an output that cuts out three times within a minute', () => {
    const unstable = watch([24, 40, 57], 80)
    expect(unstable.indexOf(true)).toBe(57)
  })

  it('ignores one bad moment, and gaps while the output starts', () => {
    expect(watch([0, 1, 2, 30], 200)).not.toContain(true)
  })

  it('counts a hiccup that goes on for seconds only once', () => {
    expect(watch([10, 11, 12, 13, 14, 15, 16, 17], 100)).not.toContain(true)
  })

  it('reports an output that never stops cutting out', () => {
    const everyTwoSeconds = Array.from({ length: 30 }, (_, i) => 10 + 2 * i)
    expect(watch(everyTwoSeconds, 70).indexOf(true)).toBe(22)
  })

  it('calms down once the output holds for a minute', () => {
    expect(watch([10, 20, 30], 200).at(-1)).toBe(false)
  })

  it('stays silent when the browser cannot tell', () => {
    expect(new DropoutMonitor().update(null, 100)).toBe(false)
  })
})

describe('LevelMeter', () => {
  const at = (db: number) => 10 ** (db / 20)
  const glows = (meter: LevelMeter) =>
    Array.from({ length: METER_LAMPS }, (_, lamp) => Math.round(meter.glow(lamp) * 100) / 100)

  it('has 17 lamps from -48 to 0 dBFS, all dark at rest', () => {
    expect(METER_LAMPS).toBe(17)
    expect(glows(new LevelMeter()).every((glow) => glow === 0)).toBe(true)
  })

  it('lights lamps up to the level, the last one partly', () => {
    const meter = new LevelMeter()
    meter.update(at(-10), 0.04)
    // -48 … -12 fully, -9 for the 2 of its 3 dB that are reached, louder ones dark.
    expect(glows(meter)).toEqual([...Array(13).fill(1), 0.67, 0, 0, 0])
    meter.update(1, 0.04)
    expect(glows(meter)).toEqual(Array(17).fill(1))
  })

  it('falls slowly and holds the peak for 1.5 s', () => {
    const meter = new LevelMeter()
    meter.update(at(-6), 0.04)
    for (let i = 0; i < 25; i++) meter.update(0, 0.04)
    expect(meter.level).toBeCloseTo(-30)
    expect(meter.peak).toBeCloseTo(-6)
    expect(meter.glow(14)).toBeCloseTo(0.6)
    for (let i = 0; i < 100; i++) meter.update(0, 0.04)
    expect(meter.peak).toBeLessThan(-48)
  })

  it('reports clipping for 3 s, and only at full scale', () => {
    const meter = new LevelMeter()
    meter.update(0.999, 0.04)
    expect(meter.clipping).toBe(false)
    meter.update(32767 / 32768, 0.04)
    meter.update(0.1, 2.9)
    expect(meter.clipping).toBe(true)
    meter.update(0.1, 0.2)
    expect(meter.clipping).toBe(false)
  })
})
