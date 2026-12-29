import { describe, expect, it } from 'vitest'
import { SessionLog } from './session-log'
import type { BufferReport, Report } from './types'

const BUFFER: BufferReport = {
  buffering: false,
  fillMs: 600,
  lowestMs: 590,
  highestMs: 610,
  underruns: 0,
  overflows: 0,
  recentres: 0,
}

const report = (change: Partial<Report> = {}, buffer: Partial<BufferReport> = {}): Report => ({
  left: 0.5,
  right: 0.25,
  buffer: { ...BUFFER, ...buffer },
  lost: 0,
  outputDropouts: 0,
  ...change,
})

describe('SessionLog', () => {
  it('has nothing to show before the first report', () => {
    expect(new Set(Object.values(new SessionLog().figures()))).toEqual(new Set(['–']))
  })

  it('keeps the highest peak, the quietest 2 seconds and the range of the buffer', () => {
    const log = new SessionLog()
    let seconds = 0
    const run = (count: number, ...change: Parameters<typeof report>) => {
      for (let i = 0; i < count; i++) log.add(report(...change), (seconds += 0.04))
    }
    // Filling at the start says nothing about the lowest fill.
    run(10, { left: 0, right: 0 }, { buffering: true, fillMs: 10, lowestMs: 0, highestMs: 20 })
    run(100, { left: 0.5, right: 0.25 })
    run(110, { left: 0.1, right: 0.1 }, { lowestMs: 544, highestMs: 616 })
    run(60, { left: 0.25, right: 0.5 })
    expect(log.figures()).toMatchObject({
      time: '00:10',
      level: '-12.0 dB / -6.0 dB',
      highest: '-6.0 dB',
      quietest: '-20.0 dB',
      fill: '600 ms',
      range: '544 ms / 616 ms',
    })
  })

  it('notes only counters that grew, together when they grew together', () => {
    const log = new SessionLog()
    log.add(report(), 1)
    log.add(report({ outputDropouts: 1 }), 16)
    log.add(report({ outputDropouts: 1 }), 17)
    log.add(report({ outputDropouts: 2, lost: 3 }), 65)
    expect(log.events).toEqual(['00:16 Output dropouts: 1', '01:05 Lost 10 ms blocks: 3, Output dropouts: 2'])
  })

  it('says what cannot be measured in basic mode', () => {
    const log = new SessionLog()
    log.add(report({ buffer: null, lost: null, outputDropouts: null }), 1)
    expect(log.figures()).toMatchObject({
      fill: 'managed by the browser',
      range: 'not measured',
      underruns: 'not measured',
      lost: 'not measured',
      outputDropouts: 'not measured',
    })
    expect(log.events).toEqual([])
  })

  it('leaves out the quiet between tracks and everything while stopped', () => {
    const log = new SessionLog()
    log.change('starting', 'ready', 0)
    log.change('playing', 'starting', 0)
    log.change('quiet', 'playing', 200)
    log.change('playing', 'quiet', 205)
    log.change('ready', 'playing', 300)
    log.change('no-turntable', 'ready', 400)
    log.change('ready', 'no-turntable', 500)
    expect(log.events).toEqual(['00:00 Playing', '05:00 Stopped'])
  })

  it('notes one disconnection however often reconnecting fails, and Stop while it waits', () => {
    const log = new SessionLog()
    log.change('playing', 'starting', 0)
    log.change('input-lost', 'playing', 5)
    log.change('input-lost', 'starting', 6)
    log.change('input-lost', 'starting', 7)
    log.change('playing', 'starting', 8)
    log.change('input-lost', 'playing', 9)
    log.change('no-turntable', 'input-lost', 12)
    expect(log.events).toEqual([
      '00:00 Playing',
      '00:05 Turntable disconnected',
      '00:08 Playing',
      '00:09 Turntable disconnected',
      '00:12 Stopped',
    ])
  })

  it('does not count the time without the turntable, and shows nothing as current after Stop', () => {
    const log = new SessionLog()
    for (let i = 1; i <= 60; i++) log.add(report(), i)
    log.change('input-lost', 'playing', 60)
    expect(log.figures()).toMatchObject({ level: '–', fill: '–', highest: '-6.0 dB' })
    log.add(report({}, { buffering: true }), 1855)
    log.add(report({}, { buffering: true }), 1860)
    log.add(report(), 1861)
    expect(log.figures()).toMatchObject({ time: '01:01', fill: '600 ms' })
  })

  it('does not call one faint report after a pause of the page quiet', () => {
    const log = new SessionLog()
    log.add(report({ left: 0.0001, right: 0 }), 3)
    expect(log.figures().quietest).toBe('–')
  })

  it('makes room when the connection is terrible', () => {
    const log = new SessionLog()
    for (let i = 1; i <= 500; i++) log.add(report({ outputDropouts: i }), i)
    expect(log.events).toHaveLength(200)
    expect(log.events.at(-1)).toBe('08:20 Output dropouts: 500')
  })
})
