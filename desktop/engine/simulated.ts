import { existsSync, readFileSync, watchFile } from 'node:fs'
import type { Addon, Hardware, HardwareDevice, Pipeline } from './addon'

/**
 * A turntable that plays 440 Hz (left at half, right at a quarter of full scale) and two outputs,
 * all in real time, for the tests of the Mac app. The sound path in between is the real one.
 *
 * NEEDLE_SIMULATION names a file with `{ "missing": [uid, …], "defaultOutput": uid }`, to pull out cables.
 */

const RATE = 48_000
const DEVICES: HardwareDevice[] = [
  { uid: 'turntable', name: 'USB AUDIO  CODEC', transport: 'usb ', input: true, output: false },
  { uid: 'microphone', name: 'MacBook Pro Microphone', transport: 'bltn', input: true, output: false },
  { uid: 'speakers', name: 'MacBook Pro Speakers', transport: 'bltn', input: false, output: true },
  { uid: 'airpods', name: 'AirPods Pro', transport: 'blue', input: false, output: true },
]
const LATENCY_SECONDS: Record<string, number> = { speakers: 0.03, airpods: 0.16 }

interface World {
  missing: string[]
  defaultOutput: string
}

export function simulate(PipelineClass: Addon['Pipeline']): Hardware {
  const file = process.env.NEEDLE_SIMULATION
  const readWorld = (): World => ({
    missing: [],
    defaultOutput: 'speakers',
    ...(file && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Partial<World>) : {}),
  })
  let world = readWorld()
  const connected = (uid: string) => DEVICES.some((d) => d.uid === uid) && !world.missing.includes(uid)
  const fail = (kind: string): never => {
    throw Object.assign(new Error(`simulated: ${kind}`), { kind })
  }

  let playing: { pipeline: Pipeline; input: string; output: string; timer: ReturnType<typeof setInterval> } | null = null

  const run = (pipeline: Pipeline) => {
    const startedAt = performance.now()
    const block = new Float32Array(2 * 480)
    let frame = 0
    return setInterval(() => {
      if (!playing) return
      for (; frame < ((performance.now() - startedAt) / 1000) * RATE; frame += 480) {
        if (connected(playing.input)) {
          for (let i = 0; i < 480; i++) {
            const sample = Math.sin((2 * Math.PI * 440 * (frame + i)) / RATE)
            block[i] = sample / 2
            block[480 + i] = sample / 4
          }
          pipeline.input(block, frame)
        }
        if (connected(playing.output)) pipeline.output(block, frame)
      }
    }, 5)
  }

  const hardware: Hardware = {
    devices: () => DEVICES.filter(({ uid }) => connected(uid)),
    defaultOutput: () => world.defaultOutput,
    onChange(listener) {
      if (!file) return
      watchFile(file, { interval: 50 }, () => {
        world = readWorld()
        listener()
      })
    },
    open({ input, output, bufferSeconds, tone }) {
      hardware.close()
      if (!connected(input)) fail('input-missing')
      if (!connected(output)) fail('output')
      const pipeline = new PipelineClass(RATE, bufferSeconds, tone)
      playing = { pipeline, input, output, timer: run(pipeline) }
      return { rate: RATE, channels: 2 }
    },
    close() {
      if (playing) clearInterval(playing.timer)
      playing = null
    },
    setOutput(uid) {
      if (!playing) return
      if (!connected(uid)) fail('output')
      playing.output = uid
      playing.pipeline.restart()
    },
    setVolume: (gain) => playing?.pipeline.setVolume(gain),
    setTone: (tone) => playing?.pipeline.setTone(tone),
    setBuffer: (seconds) => playing?.pipeline.setBuffer(seconds),
    stats: () => playing && playing.pipeline.stats(),
    spectrum: () => playing && playing.pipeline.spectrum(LATENCY_SECONDS[playing.output]),
    health: () =>
      playing && {
        inputAlive: connected(playing.input),
        inputRate: RATE,
        output: playing.output,
        outputRate: playing.output === 'airpods' ? 44_100 : RATE,
        outputLatencySeconds: LATENCY_SECONDS[playing.output],
      },
  }
  return hardware
}
