import type { Hardware } from './addon'
import { until } from './until'

/** How long an output may take for a new sample rate, or macOS for a new default output. */
const PATIENCE_MS = 1000

/** What to put back. Kept outside this process, which may crash. */
export interface Notes {
  /** Sample rates, by output. */
  rates: Record<string, { from: number; to: number }>
  /** The default output, and where macOS moved it when it was claimed. */
  defaultOutput: { from: string; to: string } | null
}
export interface Notebook {
  read: () => Notes
  write: (notes: Notes) => void
}

type Controls = Pick<Hardware, 'claim' | 'sampleRate' | 'canRunAt' | 'setSampleRate' | 'defaultOutput' | 'setDefaultOutput'>

/** Changes an output itself while a record plays, and leaves it as it was afterwards. */
export class OutputDevice {
  private readonly hardware: Controls
  private readonly notebook: Notebook
  private uid = ''
  private claimed = false
  /** The rate that was asked for, even if the output could not do it. */
  private wantedRate: number | null = null
  /** One change after another: what one session puts back must not mix with what the next one sets. */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(hardware: Controls, notebook: Notebook) {
    this.hardware = hardware
    this.notebook = notebook
  }

  /**
   * Call before playing on `uid`, while nothing plays on it. `rate` is null to leave it alone. Asking for
   * the same again changes nothing, so that a rate somebody else has set meanwhile stays.
   * Returns whether the output is ours alone.
   */
  prepare(uid: string, rate: number | null, exclusive: boolean): Promise<boolean> {
    return this.enqueue(async () => {
      if (uid !== this.uid) await this.leave()
      this.uid = uid
      // Asked every time: an output that was gone for a moment is no longer ours.
      if (exclusive) await this.claim()
      else await this.unclaim()
      if (rate !== this.wantedRate) {
        await this.restoreRate(uid)
        this.wantedRate = rate
        if (rate !== null) await this.changeRate(uid, rate)
      }
      return this.claimed
    })
  }

  /** Lets other apps play again. Only after this is the default output of the system the real one. */
  share(): Promise<void> {
    return this.enqueue(() => this.unclaim())
  }

  /** Leaves the output as it was found. Call when nothing plays on it any more. */
  release(): Promise<void> {
    return this.enqueue(() => this.leave())
  }

  /** Puts back what a crash or a pulled cable has left behind. */
  repair(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.claimed) await this.restoreDefault()
      for (const uid of Object.keys(this.notebook.read().rates)) if (uid !== this.uid) await this.restoreRate(uid)
    })
  }

  private async leave(): Promise<void> {
    const { uid } = this
    if (uid) await this.restoreRate(uid)
    await this.unclaim()
    this.uid = ''
    this.wantedRate = null
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task)
    this.queue = result.catch(() => {})
    return result
  }

  private async claim(): Promise<void> {
    const { uid } = this
    const wasDefault = this.hardware.defaultOutput() === uid
    this.claimed = this.hardware.claim(uid, true)
    if (this.claimed && wasDefault && (await until(() => this.hardware.defaultOutput() !== uid, PATIENCE_MS))) {
      this.note({ defaultOutput: { from: uid, to: this.hardware.defaultOutput() } })
    }
  }

  private async unclaim(): Promise<void> {
    if (!this.claimed) return
    this.claimed = false
    this.hardware.claim(this.uid, false)
    await this.restoreDefault()
  }

  private async restoreDefault(): Promise<void> {
    const { defaultOutput } = this.notebook.read()
    if (!defaultOutput) return
    const { from, to } = defaultOutput
    // Only if it is still where macOS put it: anything else was chosen by the user. And once an output
    // is unplugged, macOS decides by itself what happens when it comes back.
    if (this.hardware.defaultOutput() === to && this.hardware.sampleRate(from) > 0) {
      this.hardware.setDefaultOutput(from)
      await until(() => this.hardware.defaultOutput() === from, PATIENCE_MS)
    }
    this.note({ defaultOutput: null })
  }

  private async changeRate(uid: string, to: number): Promise<void> {
    const now = this.hardware.sampleRate(uid)
    if (now === to || now === 0 || !this.hardware.canRunAt(uid, to)) return
    const { rates } = this.notebook.read()
    // Written down first: from here on a crash would leave the new rate behind. A note that is still
    // there is about an older change that could not be undone yet, and knows the real rate.
    this.note({ rates: { ...rates, [uid]: { from: rates[uid]?.from ?? now, to } } })
    this.hardware.setSampleRate(uid, to)
    await until(() => this.hardware.sampleRate(uid) === to, PATIENCE_MS)
  }

  private async restoreRate(uid: string): Promise<void> {
    const { [uid]: note, ...others } = this.notebook.read().rates
    if (!note) return
    const now = this.hardware.sampleRate(uid)
    // Not connected: it gets its rate back when it is.
    if (now === 0) return
    // Another rate was set by somebody else, and stays.
    if (now === note.to) {
      this.hardware.setSampleRate(uid, note.from)
      const changed = () => ![0, note.to].includes(this.hardware.sampleRate(uid))
      // It refuses, is slow, or has gone for a moment. The next `repair` tries again.
      if (!(await until(changed, PATIENCE_MS))) return
    }
    this.note({ rates: others })
  }

  private note(change: Partial<Notes>): void {
    this.notebook.write({ ...this.notebook.read(), ...change })
  }
}
