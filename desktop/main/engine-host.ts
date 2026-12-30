import { MessageChannelMain, app, utilityProcess } from 'electron'
import type { MessagePortMain, UtilityProcess } from 'electron'
import { join } from 'node:path'

/** Loading the compiled engine takes a moment; much longer means that it hangs. */
const START_TIMEOUT_MS = 5000
/** To fade out and put everything back; an output takes up to a second for each change. */
const QUIT_TIMEOUT_MS = 5000

let running: Promise<UtilityProcess> | null = null

/** The sound has a process of its own: if it crashes, the window stays. */
function start(): Promise<UtilityProcess> {
  const child = utilityProcess.fork(join(__dirname, 'engine.cjs'), [], {
    serviceName: 'Needle Audio',
    // What to put back on the outputs after a crash.
    env: { ...process.env, NEEDLE_NOTES: join(app.getPath('userData'), 'outputs-to-restore.json') },
  })
  const started = new Promise<UtilityProcess>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('the audio process did not answer'))
    }, START_TIMEOUT_MS)
    child.once('message', () => {
      clearTimeout(timer)
      resolve(child)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      if (running === started) running = null
      reject(new Error(`the audio process ended with code ${code}`))
    })
  })
  return started
}

/** Whether the native engine can be used. NEEDLE_ENGINE=browser goes without it. */
export async function startEngine(): Promise<boolean> {
  if (process.env.NEEDLE_ENGINE === 'browser') return false
  try {
    running = start()
    await running
    return true
  } catch (error) {
    console.error(error)
    return false
  }
}

/** One end of a new line to the audio process, which is started again if it has ended. */
export async function connectEngine(): Promise<MessagePortMain> {
  running ??= start()
  const child = await running
  const { port1, port2 } = new MessageChannelMain()
  child.postMessage('connect', [port1])
  return port2
}

/** Lets it leave the outputs as they were. */
export async function stopEngine(): Promise<void> {
  const child = await running?.catch(() => null)
  if (!child) return
  await new Promise<void>((resolve) => {
    child.once('exit', () => resolve())
    setTimeout(resolve, QUIT_TIMEOUT_MS)
    child.postMessage('quit')
  })
}
