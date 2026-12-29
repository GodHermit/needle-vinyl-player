import { LossDetector } from './loss-detector'
import type { WorkerCommand, WorkerMessage } from './types'

/** Where the audio goes: straight to the audio thread, never through the page. */
let output: MessagePort | null = null
let lost = 0
const losses = new LossDetector()

const tell = (message: WorkerMessage) => postMessage(message)

onmessage = ({ data }: MessageEvent<WorkerCommand>) => {
  if (data.type === 'read') {
    read(data.readable).then(
      () => tell({ type: 'ended' }),
      (error: unknown) => tell({ type: 'failed', message: String(error) }),
    )
  } else {
    losses.reset()
    output = data.port
  }
}

async function read(readable: ReadableStream<AudioData>): Promise<void> {
  const reader = readable.getReader()
  let sampleRate = 0
  let channels = 0
  for (;;) {
    const { value: block, done } = await reader.read()
    if (done) return
    try {
      if (block.sampleRate !== sampleRate || block.numberOfChannels !== channels) {
        sampleRate = block.sampleRate
        channels = block.numberOfChannels
        // The page builds an output for this format, then connects it.
        output = null
        tell({ type: 'format', sampleRate, channels })
      }
      if (output) forward(block, output)
    } finally {
      block.close()
    }
  }
}

function forward(block: AudioData, port: MessagePort): void {
  const newlyLost = losses.push(block.timestamp, (block.numberOfFrames / block.sampleRate) * 1e6)
  if (newlyLost > 0) {
    lost += newlyLost
    tell({ type: 'lost', total: lost })
  }
  const frames = block.numberOfFrames
  const planar = new Float32Array(frames * 2)
  for (let channel = 0; channel < 2; channel++) {
    // A mono input plays on both sides.
    const planeIndex = Math.min(channel, block.numberOfChannels - 1)
    block.copyTo(planar.subarray(channel * frames, (channel + 1) * frames), {
      planeIndex,
      format: 'f32-planar',
    })
  }
  port.postMessage(planar, [planar.buffer])
}
