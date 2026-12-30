import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notebookIn } from '../engine/notebook'
import { OutputDevice } from '../engine/output-device'
import type { Notes } from '../engine/output-device'
import { OwnVolume } from '../engine/own-volume'

/** Outputs that take their time, and a macOS that moves its default away from a claimed one. */
function fakeOutputs() {
  const world = {
    rates: { speakers: 48_000, monitor: 48_000 } as Record<string, number>,
    possible: [44_100, 48_000],
    claimed: '',
    defaultOutput: 'speakers',
    notes: { rates: {}, defaultOutput: null } as Notes,
    /** An output that ignores what it is told. */
    stubborn: false,
    asked: [] as string[],
  }
  const controls: ConstructorParameters<typeof OutputDevice>[0] = {
    claim: (uid, exclusive) => {
      world.claimed = exclusive ? uid : ''
      if (exclusive && world.defaultOutput === uid) setTimeout(() => (world.defaultOutput = 'monitor'), 100)
      return exclusive
    },
    sampleRate: (uid) => world.rates[uid] ?? 0,
    canRunAt: (_uid, rate) => world.possible.includes(rate),
    setSampleRate: (uid, rate) => {
      world.asked.push(`${uid} ${rate}`)
      if (!world.stubborn) setTimeout(() => (world.rates[uid] = rate), 100)
    },
    defaultOutput: () => world.defaultOutput,
    setDefaultOutput: (uid) => void setTimeout(() => (world.defaultOutput = uid), 100),
  }
  const start = () => new OutputDevice(controls, { read: () => world.notes, write: (notes) => (world.notes = notes) })
  return { world, start, device: start() }
}

/** Lets time pass until it is done. */
async function done<T>(promise: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(5000)
  return promise
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('OutputDevice', () => {
  it('waits for the new rate, and puts the old one back', async () => {
    const { world, device } = fakeOutputs()
    let ready = false
    const prepared = device.prepare('speakers', 44_100, false).then(() => (ready = true))
    await vi.advanceTimersByTimeAsync(50)
    expect(ready).toBe(false)
    expect(world.notes.rates).toEqual({ speakers: { from: 48_000, to: 44_100 } })
    await done(prepared)
    expect(world.rates.speakers).toBe(44_100)
    await done(device.release())
    expect(world.rates.speakers).toBe(48_000)
    expect(world.notes.rates).toEqual({})
  })

  it('leaves a rate alone that the output cannot do or already has', async () => {
    const { world, device } = fakeOutputs()
    await done(device.prepare('speakers', 96_000, false))
    await done(device.prepare('monitor', 48_000, false))
    await done(device.release())
    expect(world.asked).toEqual([])
  })

  it('puts the rate of one output back before it goes on with the next', async () => {
    const { world, device } = fakeOutputs()
    const both = Promise.all([device.prepare('speakers', 44_100, false), device.prepare('monitor', 44_100, false)])
    await done(both)
    expect(world.rates).toEqual({ speakers: 48_000, monitor: 44_100 })
    expect(Object.keys(world.notes.rates)).toEqual(['monitor'])
  })

  it('repairs the rate after a crash, but not on the output in use', async () => {
    const { world, start, device } = fakeOutputs()
    await done(device.prepare('speakers', 44_100, false))
    await done(device.repair())
    expect(world.rates.speakers).toBe(44_100)
    // The process is gone without a goodbye.
    await done(start().repair())
    expect(world.rates.speakers).toBe(48_000)
    expect(world.notes.rates).toEqual({})
  })

  it('keeps the note of an output that is not connected', async () => {
    const { world, start } = fakeOutputs()
    const note = { from: 48_000, to: 44_100 }
    world.notes = { rates: { dock: note }, defaultOutput: null }
    await done(start().repair())
    expect(world.notes.rates).toEqual({ dock: note })
    world.rates.dock = 44_100
    await done(start().repair())
    expect(world.rates.dock).toBe(48_000)
    expect(world.notes.rates).toEqual({})
  })

  it('tries again when an output does not take its rate back', async () => {
    const { world, device } = fakeOutputs()
    await done(device.prepare('speakers', 44_100, false))
    world.stubborn = true
    await done(device.release())
    expect(world.notes.rates).toEqual({ speakers: { from: 48_000, to: 44_100 } })
    // A new record meanwhile does not make the wrong rate the real one.
    world.possible = [44_100, 48_000, 32_000]
    await done(device.prepare('speakers', 32_000, false))
    expect(world.notes.rates.speakers.from).toBe(48_000)
    world.notes.rates.speakers.to = 44_100
    world.stubborn = false
    await done(device.release())
    expect(world.rates.speakers).toBe(48_000)
    expect(world.notes.rates).toEqual({})
  })

  it('keeps the note of an output that goes away while it changes back', async () => {
    const { world, device } = fakeOutputs()
    await done(device.prepare('speakers', 44_100, false))
    world.stubborn = true
    const released = device.release()
    await vi.advanceTimersByTimeAsync(10)
    delete world.rates.speakers
    await done(released)
    expect(world.notes.rates).toEqual({ speakers: { from: 48_000, to: 44_100 } })
  })

  it('keeps the rate when only the exclusive use ends', async () => {
    const { world, device } = fakeOutputs()
    await done(device.prepare('speakers', 44_100, true))
    expect(await done(device.prepare('speakers', 44_100, false))).toBe(false)
    expect(world.claimed).toBe('')
    expect(world.asked).toEqual(['speakers 44100'])
  })

  it('takes an output again that was gone for a moment', async () => {
    const { world, device } = fakeOutputs()
    await done(device.prepare('speakers', null, true))
    world.claimed = ''
    expect(await done(device.prepare('speakers', null, true))).toBe(true)
    expect(world.claimed).toBe('speakers')
  })

  it('is done only when the default output is the old one again', async () => {
    const { world, device } = fakeOutputs()
    await done(device.prepare('speakers', null, true))
    let atTheEnd = ''
    await done(device.share().then(() => (atTheEnd = world.defaultOutput)))
    expect(atTheEnd).toBe('speakers')
  })

  it('brings the default output back after a crash', async () => {
    const { world, start, device } = fakeOutputs()
    await done(device.prepare('speakers', null, true))
    await done(device.repair())
    expect(world.defaultOutput).toBe('monitor')
    await done(start().repair())
    expect(world.defaultOutput).toBe('speakers')
    expect(world.notes.defaultOutput).toBeNull()
  })

  it('leaves the default output to macOS once the old one is unplugged', async () => {
    const { world, start, device } = fakeOutputs()
    await done(device.prepare('speakers', null, true))
    delete world.rates.speakers
    await done(start().repair())
    expect(world.defaultOutput).toBe('monitor')
    expect(world.notes.defaultOutput).toBeNull()
  })

  it('brings the default output back that macOS has moved away', async () => {
    const { world, device } = fakeOutputs()
    expect(await done(device.prepare('speakers', null, true))).toBe(true)
    expect(world).toMatchObject({ claimed: 'speakers', defaultOutput: 'monitor' })
    await done(device.release())
    expect(world).toMatchObject({ claimed: '', defaultOutput: 'speakers' })
  })

  it('does not touch a default output that the user has chosen', async () => {
    const { world, device } = fakeOutputs()
    await done(device.prepare('speakers', null, true))
    world.defaultOutput = 'pods'
    await done(device.release())
    expect(world.defaultOutput).toBe('pods')

    world.defaultOutput = 'monitor'
    await done(device.prepare('speakers', null, true))
    await done(device.release())
    expect(world.defaultOutput).toBe('monitor')
  })
})

describe('notebookIn', () => {
  const NOTHING = { rates: {}, defaultOutput: null }
  const NOTES = { rates: { speakers: { from: 48_000, to: 44_100 } }, defaultOutput: { from: 'pods', to: 'speakers' } }
  let folder = ''
  beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'needle-notes-'))))
  afterEach(() => rmSync(folder, { recursive: true }))

  it('remembers, and leaves nothing else behind', () => {
    const file = join(folder, 'notes.json')
    expect(notebookIn(file).read()).toEqual(NOTHING)
    notebookIn(file).write(NOTES)
    expect(notebookIn(file).read()).toEqual(NOTES)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(NOTES)
    expect(readdirSync(folder)).toEqual(['notes.json'])
  })

  it('ignores what is damaged', () => {
    const file = join(folder, 'notes.json')
    const damaged = [
      '{"rates',
      'null',
      '7',
      '{"rates":7,"defaultOutput":7}',
      '{"rates":{"speakers":null,"pods":{"from":-1,"to":44100},"dock":{"from":"x","to":1}},"defaultOutput":{"from":"pods"}}',
    ]
    for (const text of damaged) {
      writeFileSync(file, text)
      expect(notebookIn(file).read()).toEqual(NOTHING)
    }
  })

  it('works without a file', () => {
    const notebook = notebookIn(undefined)
    notebook.write(NOTES)
    expect(notebook.read()).toEqual(NOTES)
  })
})

describe('OwnVolume', () => {
  /** 0.01 of its volume is 1 dB. `lowest`: it does not go below. `delay`: until it shows a new volume. */
  function setup({ lowest = 0, delay = 0 } = {}) {
    const volumes: Record<string, number> = { pods: 0.8 }
    const taken = vi.fn()
    const own = new OwnVolume(
      {
        deviceVolume: (uid) => volumes[uid] ?? null,
        setDeviceVolume: (uid, volume) => {
          const set = () => (volumes[uid] = Math.max(volume, lowest))
          if (delay) setTimeout(set, delay)
          else set()
        },
        volumeChangedBy: (uid, decibels) => volumes[uid] + decibels / 100,
        decibelsBetween: (_uid, from, to) => (to - from) * 100,
      },
      taken,
    )
    return { volumes, own, taken }
  }
  const quiet = () => Promise.resolve()

  it('turns the output down by the gain of Needle, and up again', async () => {
    const { volumes, own } = setup()
    await done(own.takeOver('pods', 0.1))
    expect(volumes.pods).toBeCloseTo(0.6)
    expect(own.gain('pods', 0.1)).toBe(1)
    await done(own.giveBack(quiet()))
    expect(volumes.pods).toBe(0.8)
    await done(own.takeOver('pods', 0))
    expect(volumes.pods).toBe(0)
    expect(own.gain('pods', 0)).toBe(1)
  })

  it('goes on with the gain of Needle until a slow output is down', async () => {
    const { volumes, own, taken } = setup({ delay: 100 })
    void own.takeOver('pods', 0.1)
    expect(own.gain('pods', 0.1)).toBe(0.1)
    await vi.advanceTimersByTimeAsync(90)
    expect(own.gain('pods', 0.1)).toBe(0.1)
    expect(taken).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(50)
    expect(own.gain('pods', 0.1)).toBe(1)
    expect(taken).toHaveBeenCalledTimes(1)
    await done(own.giveBack(quiet()))
    expect(volumes.pods).toBe(0.8)
  })

  it('leaves the rest to Needle when the output cannot go down far enough', async () => {
    const { own } = setup({ lowest: 0.7 })
    await done(own.takeOver('pods', 0.1))
    // 10 dB of 20.
    expect(own.gain('pods', 0.1)).toBeCloseTo(10 ** (-10 / 20))
    expect(own.gain('speakers', 0.1)).toBe(1)
  })

  it('waits until the loud part has been heard before it turns the output up', async () => {
    const { volumes, own } = setup()
    await done(own.takeOver('pods', 0.1))
    const given = own.giveBack(new Promise((resolve) => setTimeout(resolve, 200)))
    await vi.advanceTimersByTimeAsync(190)
    expect(volumes.pods).toBeCloseTo(0.6)
    await done(given)
    expect(volumes.pods).toBe(0.8)
  })

  it('follows a change of mind in the middle', async () => {
    const { volumes, own } = setup()
    await done(own.takeOver('pods', 0.1))
    const given = own.giveBack(quiet())
    await done(own.takeOver('pods', 0.1))
    await given
    // Not turned down twice either.
    expect(volumes.pods).toBeCloseTo(0.6)
    await done(own.giveBack(quiet()))
    expect(volumes.pods).toBe(0.8)

    const slow = setup({ delay: 100 })
    const taken = slow.own.takeOver('pods', 0.1)
    await done(slow.own.giveBack(new Promise((resolve) => setTimeout(resolve, 200))))
    await taken
    expect(slow.volumes.pods).toBe(0.8)
    expect(slow.taken).not.toHaveBeenCalled()
  })

  it('keeps a volume that was set meanwhile', async () => {
    const { volumes, own } = setup()
    await done(own.takeOver('pods', 0.1))
    volumes.pods = 0.3
    await done(own.giveBack(quiet()))
    expect(volumes.pods).toBe(0.3)
  })

  it('leaves an output silent that somebody has silenced', async () => {
    const { volumes, own } = setup()
    volumes.pods = 0.22
    await done(own.takeOver('pods', 0.1))
    expect(volumes.pods).toBeCloseTo(0.02)
    volumes.pods = 0
    await done(own.giveBack(quiet()))
    expect(volumes.pods).toBe(0)
  })

  it('leaves an output without a volume alone', async () => {
    const { volumes, own } = setup()
    await done(own.takeOver('monitor', 0.1))
    await done(own.giveBack(quiet()))
    expect(volumes).toEqual({ pods: 0.8 })
  })
})
