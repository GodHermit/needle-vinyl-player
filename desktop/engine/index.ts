import type { MessagePortMain } from 'electron'
import type { EngineCommand, EngineMessage, OutputSettings, OutputState } from '../../src/lib/audio/native-protocol'
import type { Addon, Hardware } from './addon'
import { listDevices } from './devices'
import { notebookIn } from './notebook'
import { OutputDevice } from './output-device'
import { OwnVolume } from './own-volume'
import { EngineSession, asFailure } from './session'

// The audio process of the Mac app. Its JavaScript only starts, stops and measures: the sound runs
// through the compiled engine, on threads of Core Audio.

const addon = require('./needle.node') as Addon
const simulated = process.env.NEEDLE_ENGINE === 'simulated'
const hardware: Hardware = simulated
  ? (require('./simulated.cjs') as typeof import('./simulated')).simulate(addon.Pipeline)
  : addon

const device = new OutputDevice(hardware, notebookIn(process.env.NEEDLE_NOTES))
const ownVolume = new OwnVolume(hardware, volumeChanged)

/** Changes come in bursts: a device that is plugged in announces itself several times. */
const SETTLE_MS = 100

let port: MessagePortMain | null = null
let session: { id: number; running: EngineSession } | null = null
let visible = true
/** Null until the page has told; then the outputs are left alone. */
let settings: OutputSettings | null = null
let sinkId = ''
/** There is one set of devices, so a session opens only after all before it have closed. */
let closing: Promise<unknown> = Promise.resolve()

const LEAVE_ALONE: OutputSettings = { way: 'direct', sides: false, matchRate: false, ownVolume: false }

function send(message: EngineMessage): void {
  port?.postMessage(message)
  // The session has just started to play in a new way.
  if (message.type === 'info') sendState()
}

const uidOf = (sink: string) => sink || hardware.defaultOutput()

let lastState = ''
function sendState(): void {
  const uid = uidOf(sinkId)
  const state: OutputState = {
    sinkId,
    rate: hardware.sampleRate(uid),
    volume: hardware.deviceVolume(uid),
    ...(session?.running.outputState(sinkId) ?? { way: null, gain: null, mono: false }),
  }
  const text = JSON.stringify(state)
  if (text === lastState) return
  lastState = text
  port?.postMessage({ type: 'output-state', state } satisfies EngineMessage)
}

function volumeChanged(): void {
  session?.running.applyVolume()
  sendState()
}

function changeSettings(next: OutputSettings, gain: number): void {
  const before = settings
  settings = next
  // Whoever turns the music down does so before the other one stops, or it would jump at the listener.
  if (before && !before.ownVolume && next.ownVolume) void ownVolume.takeOver(uidOf(sinkId), gain)
  session?.running.setSettings(next)
  if (before?.ownVolume && !next.ownVolume) void ownVolume.giveBack(session?.running.heard() ?? Promise.resolve())
}

async function closeSession(): Promise<void> {
  const last = session?.running
  session = null
  closing = Promise.all([closing, last?.close()])
  await closing
  sendState()
}

async function openSession({ session: id, options }: Extract<EngineCommand, { type: 'open' }>): Promise<void> {
  const closed = closeSession()
  // Known from now on, so that Stop also ends a session that has not started yet.
  const running = new EngineSession({ hardware, device, ownVolume, settings: settings ?? LEAVE_ALONE, visible, send }, id, options)
  session = { id, running }
  await closed
  try {
    await running.open()
  } finally {
    sendState()
  }
}

async function obey(command: EngineCommand): Promise<void> {
  if (command.type === 'visible') {
    visible = command.visible
    if (session) session.running.visible = visible
    return
  }
  if (command.type === 'settings') {
    sinkId = command.sinkId
    changeSettings(command.settings, command.gain)
    return sendState()
  }
  if (command.type === 'own-volume') {
    // The user has just chosen another output, or switched it off.
    if (command.sinkId !== sinkId || !settings?.ownVolume) return
    return hardware.setDeviceVolume(uidOf(sinkId), command.volume)
  }
  if (command.type === 'devices') return
  if (command.type === 'open') return openSession(command)
  // The page may still talk to a session that is gone.
  if (session?.id !== command.session) return
  const { running } = session
  if (command.type === 'gain') {
    running.setGain(command.gain)
    sendState()
  } else if (command.type === 'tone') running.setTone(command.tone)
  else if (command.type === 'buffer') running.setBuffer(command.seconds)
  else if (command.type === 'output') {
    const switched = running.setOutput(command.sinkId)
    sendState()
    await switched
  } else await closeSession()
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
    sendState()
    session?.running.check()
    void device.repair()
  }, SETTLE_MS)
}, volumeChanged)

process.parentPort.on('message', ({ data, ports: [next] }) => {
  if (data === 'quit') {
    port = null
    // A Play that has just failed may still be putting things back.
    void closeSession()
      .then(() => device.release())
      .finally(() => process.exit())
    return
  }
  // The page was loaded again, and with it the old line has gone.
  void closeSession()
  port = next
  lastState = ''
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
void device.repair()
process.parentPort.postMessage('ready')
