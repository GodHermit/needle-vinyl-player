import { MessageChannelMain, utilityProcess } from 'electron'
import type { MessagePortMain, UtilityProcess } from 'electron'
import { join } from 'node:path'

/** Loading the compiled engine takes a moment; much longer means that it hangs. */
const START_TIMEOUT_MS = 5000

let running: Promise<UtilityProcess> | null = null

/** The sound has a process of its own: if it crashes, the window stays. */
function start(): Promise<UtilityProcess> {
  const child = utilityProcess.fork(join(__dirname, 'engine.cjs'), [], { serviceName: 'Needle Audio' })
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
