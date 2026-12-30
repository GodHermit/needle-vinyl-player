import type { MessagePortMain } from 'electron'
import type { EngineCommand, EngineMessage } from '../../src/lib/audio/native-protocol'
import type { Addon, Hardware } from './addon'
import { listDevices } from './devices'
import { EngineSession, asFailure } from './session'

// The audio process of the Mac app. Its JavaScript only starts, stops and measures: the sound runs
// through the compiled engine, on threads of Core Audio.

const addon = require('./needle.node') as Addon
const simulated = process.env.NEEDLE_ENGINE === 'simulated'
const hardware: Hardware = simulated
  ? (require('./simulated.cjs') as typeof import('./simulated')).simulate(addon.Pipeline)
  : addon

/** Changes come in bursts: a device that is plugged in announces itself several times. */
const SETTLE_MS = 100

let port: MessagePortMain | null = null
let session: { id: number; running: EngineSession } | null = null
let visible = true
/** There is one set of devices, so a session opens only after all before it have closed. */
let closing: Promise<unknown> = Promise.resolve()

const send = (message: EngineMessage) => port?.postMessage(message)

async function closeSession(): Promise<void> {
  const last = session?.running
  session = null
  closing = Promise.all([closing, last?.close()])
  await closing
}

async function openSession({ session: id, options }: Extract<EngineCommand, { type: 'open' }>): Promise<void> {
  const closed = closeSession()
  // Known from now on, so that Stop also ends a session that has not started yet.
  const running = new EngineSession(hardware, id, options, visible, send)
  session = { id, running }
  await closed
  await running.open()
}

async function obey(command: EngineCommand): Promise<void> {
  if (command.type === 'visible') {
    visible = command.visible
    if (session) session.running.visible = visible
    return
  }
  if (command.type === 'devices') return
  if (command.type === 'open') return openSession(command)
  // The page may still talk to a session that is gone.
  if (session?.id !== command.session) return
  const { running } = session
  if (command.type === 'gain') running.setGain(command.gain)
  else if (command.type === 'tone') running.setTone(command.tone)
  else if (command.type === 'buffer') running.setBuffer(command.seconds)
  else if (command.type === 'output') await running.setOutput(command.sinkId)
  else await closeSession()
}

async function receive(command: EngineCommand): Promise<void> {
  try {
    await obey(command)
    if (!('call' in command)) return
    send({ type: 'result', call: command.call, ...(command.type === 'devices' && { devices: listDevices(hardware) }) })
  } catch (error) {
    const { kind, message } = asFailure(error)
    if ('call' in command) send({ type: 'error', call: command.call, kind, message })
    else console.error(message)
  }
}

let changed: ReturnType<typeof setTimeout> | undefined
hardware.onChange(() => {
  clearTimeout(changed)
  changed = setTimeout(() => {
    send({ type: 'devices-changed' })
    session?.running.check()
  }, SETTLE_MS)
})

process.parentPort.on('message', ({ ports: [next] }) => {
  // The page was loaded again, and with it the old line has gone.
  void closeSession()
  port = next
  next.on('message', ({ data }) => {
    if (port === next) void receive(data as EngineCommand)
  })
  next.on('close', () => {
    if (port !== next) return
    port = null
    void closeSession()
  })
  next.start()
})
process.parentPort.postMessage('ready')
