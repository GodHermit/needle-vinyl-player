import { BUFFER_SECONDS } from './constants'
import type { BufferSize } from './constants'
import {
  SYSTEM_DEFAULT,
  findDevice,
  listInputs,
  listOutputs,
  preselectInput,
  systemOutputLabel,
} from './devices'
import type { AudioDevice, DeviceInfo, RememberedDevice } from './devices'
import { DropoutMonitor } from './dropout-monitor'
import { AudioFailure, asFailure } from './failure'
import type { FailureKind } from './failure'
import type { AudioSession, SessionEvents, SessionOptions } from './session'
import { ReportTotals } from './report-totals'
import { SessionLog } from './session-log'
import type { Spectrum } from './spectrum'
import { SignalMonitor } from './signal-monitor'
import { canStop, isActive, nextStatus } from './status'
import type { Status, StatusEvent } from './status'
import { presetOf } from './tone'
import type { Tone } from './tone'
import type { Engine, Report, SessionInfo } from './types'

export interface Settings {
  input: RememberedDevice | null
  /** null follows the system default. */
  output: RememberedDevice | null
  /** 0 to 100. */
  volume: number
  tone: Tone
  /** The last tone the user made without a preset. */
  customTone: Tone | null
  buffer: BufferSize
}

/** Everything the interface shows. Levels are not here: they come through `onReport`. */
export interface PlayerState {
  status: Status
  /** What went wrong, when the status is `error` or access could not be asked for. */
  failure: FailureKind | null
  inputs: AudioDevice[]
  outputs: AudioDevice[]
  inputId: string | null
  outputId: string
  /** What "System default" means right now, when the browser tells. */
  systemOutput: string | null
  volume: number
  tone: Tone
  customTone: Tone | null
  buffer: BufferSize
  /** The output has cut out several times within the last minute. */
  outputUnstable: boolean
  /** Facts about the running session; null when stopped. */
  info: SessionInfo | null
}

export interface PlayerEnvironment {
  engine: Engine
  canChooseOutput: boolean
  /** False in basic mode, where the browser manages the buffer. */
  canSetBuffer: boolean
  /** The lengths to choose from. A saved one that is not among them becomes Normal. */
  bufferSizes: readonly BufferSize[]
  /** Asks for access, then stops the temporary stream. */
  requestAccess: () => Promise<void>
  /** Current microphone permission, without asking. */
  queryAccess: () => Promise<PermissionState>
  onAccessChange: (listener: () => void) => void
  enumerateDevices: () => Promise<DeviceInfo[]>
  onDeviceChange: (listener: () => void) => void
  createSession: (options: SessionOptions, events: SessionEvents) => AudioSession
  now: () => number
}

/** A device that just came back may need a moment before it can be opened. */
const RESUME_ATTEMPTS = 5
const RESUME_DELAY_MS = 1000
/** Longest step fed to the signal monitor; anything longer is a pause, not signal. */
const MAX_REPORT_GAP_SECONDS = 0.5
/** An empty buffer for this long means the turntable stopped sending, even if the browser says nothing. */
const STALL_SECONDS = 5

/** Loudness is roughly quadratic to the ear; 100 is exactly 1, which leaves samples unchanged. */
export const volumeToGain = (volume: number) => (volume / 100) ** 2

/** Device choice, play/stop and recovery. Knows nothing about React. */
export class Player {
  state: PlayerState
  readonly canSetBuffer: boolean
  readonly bufferSizes: readonly BufferSize[]
  readonly canChooseOutput: boolean

  private readonly env: PlayerEnvironment
  private readonly stateListeners = new Set<(state: PlayerState) => void>()
  private readonly reportListeners = new Set<(report: Report) => void>()

  /** The input the user picked, now or on an earlier visit. Never overwritten by an automatic choice. */
  private input: RememberedDevice | null
  private output: RememberedDevice | null
  /** The input in use, picked by the user or automatically. */
  private current: RememberedDevice | null = null
  /** The user picked the input in this visit, so even a microphone is respected. */
  private inputChosen = false
  /** Changes with every Play, Stop and input choice, so an overtaken one can tell. */
  private turn = 0
  /** Playback is only interrupted to change the input, or to switch the buffer on or off. */
  private restarting = false
  private hasAccess = false
  private session: AudioSession | null = null
  private monitor = new SignalMonitor()
  private dropouts = new DropoutMonitor()
  private totals = new ReportTotals()
  /** What was measured since Play; kept after Stop. */
  log = new SessionLog()
  private playedAt = 0
  private lastReportAt = 0
  private silentFor = 0
  private resumesLeft = 0
  /** Only the newest device refresh may change anything. */
  private refreshes = 0

  constructor(env: PlayerEnvironment, settings: Settings) {
    this.env = env
    this.canSetBuffer = env.canSetBuffer
    this.bufferSizes = env.bufferSizes
    this.canChooseOutput = env.canChooseOutput
    this.input = settings.input
    this.output = env.canChooseOutput ? settings.output : null
    this.state = {
      status: 'needs-permission',
      failure: null,
      inputs: [],
      outputs: listOutputs([], false),
      inputId: null,
      outputId: SYSTEM_DEFAULT,
      systemOutput: null,
      volume: settings.volume,
      tone: settings.tone,
      customTone: settings.customTone,
      buffer: env.bufferSizes.includes(settings.buffer) ? settings.buffer : 'normal',
      outputUnstable: false,
      info: null,
    }
  }

  get settings(): Settings {
    const { volume, tone, customTone, buffer } = this.state
    return { input: this.input, output: this.output, volume, tone, customTone, buffer }
  }

  onState(listener: (state: PlayerState) => void): () => void {
    this.stateListeners.add(listener)
    return () => this.stateListeners.delete(listener)
  }

  onReport(listener: (report: Report) => void): () => void {
    this.reportListeners.add(listener)
    return () => this.reportListeners.delete(listener)
  }

  /** Lists the devices if access was granted on an earlier visit. Never asks and never plays. */
  async init(): Promise<void> {
    this.env.onDeviceChange(() => void this.refreshDevices())
    this.env.onAccessChange(() => void this.checkAccess())
    await this.checkAccess()
  }

  /** Call only from a click. */
  async requestAccess(): Promise<void> {
    this.patch({ failure: null })
    try {
      await this.env.requestAccess()
    } catch (error) {
      const failure = asFailure(error)
      if (failure.kind === 'permission') {
        this.fail(failure)
      } else {
        // Nothing plugged in, or another app holds the default input. Access itself may be fine.
        this.patch({ failure: failure.kind })
        await this.checkAccess()
      }
      return
    }
    this.hasAccess = true
    await this.refreshDevices()
  }

  async selectInput(id: string): Promise<void> {
    const device = this.state.inputs.find((d) => d.id === id)
    if (!device) return
    this.input = { id: device.id, label: device.label }
    this.current = this.input
    this.inputChosen = true
    this.patch({ inputId: device.connected ? id : null, failure: null })
    await this.restart(() => {
      if (this.hasAccess) this.dispatch({ type: 'devices', ready: device.connected, chosen: true })
    })
  }

  async selectOutput(id: string): Promise<void> {
    const device = this.state.outputs.find((d) => d.id === id)
    if (!device || !device.connected || id === this.state.outputId) return
    this.output = id === SYSTEM_DEFAULT ? null : { id: device.id, label: device.label }
    this.dropouts = new DropoutMonitor()
    this.patch({ outputId: id, outputUnstable: false, failure: null })
    if (this.hasAccess) this.dispatch({ type: 'devices', ready: this.state.inputId !== null, chosen: true })
    if (!this.session) return
    const { session } = this
    try {
      await session.setOutput(sinkIdOf(id))
    } catch (error) {
      if (this.session === session) this.fail(error)
    }
  }

  /** The sound of this moment, for a picture of it; null when stopped. */
  readSpectrum(): Spectrum | null {
    return this.session && this.session.readSpectrum()
  }

  setVolume(volume: number): void {
    this.patch({ volume })
    this.session?.setGain(volumeToGain(volume))
  }

  setTone(tone: Tone): void {
    this.patch({ tone, customTone: presetOf(tone) ? this.state.customTone : tone })
    this.session?.setTone(tone)
  }

  async setBuffer(buffer: BufferSize): Promise<void> {
    const switched = (buffer === 'off') !== (this.state.buffer === 'off')
    this.patch({ buffer })
    // With and without a buffer the sound takes different ways through the browser.
    if (!switched) this.session?.setBuffer(BUFFER_SECONDS[buffer])
    else if (isActive(this.state.status)) await this.restart()
  }

  async play(): Promise<void> {
    const { inputId, outputId, outputs } = this.state
    if (inputId === null || isActive(this.state.status)) return
    // Never fall back to another output than the one that was chosen.
    if (!outputs.some((d) => d.id === outputId && d.connected)) {
      this.dispatch({ type: 'output-lost' })
      return
    }
    const resuming = this.state.status === 'input-lost'
    this.dispatch({ type: 'start' })
    if (this.state.status !== 'starting') return
    this.patch({ failure: null, info: null })

    this.turn++
    this.restarting = false
    // Counters cover the whole time since Play was pressed, interruptions included.
    if (!resuming) {
      this.totals = new ReportTotals()
      this.log = new SessionLog()
      this.playedAt = this.env.now()
    }
    this.monitor = new SignalMonitor()
    this.dropouts = new DropoutMonitor()
    this.lastReportAt = this.env.now()
    this.silentFor = 0
    const isCurrent = () => this.session === session
    const session = this.env.createSession(
      {
        inputId,
        sinkId: sinkIdOf(outputId),
        gain: volumeToGain(this.state.volume),
        tone: this.state.tone,
        bufferSeconds: BUFFER_SECONDS[this.state.buffer],
      },
      {
        onReport: (report) => isCurrent() && this.handleReport(report),
        onInfo: (info) => isCurrent() && this.patch({ info }),
        onInputLost: () => isCurrent() && this.loseInput(),
        onFailure: (failure) => isCurrent() && this.fail(failure),
      },
    )
    this.session = session
    try {
      await session.open()
      if (!isCurrent()) return
      this.resumesLeft = 0
      this.dispatch({ type: 'started' })
    } catch (error) {
      if (isCurrent()) this.fail(error)
    }
  }

  async stop(): Promise<void> {
    this.turn++
    this.restarting = false
    await this.halt()
  }

  /** Stops, and plays again if something was playing. */
  private async restart(whileStopped = () => {}): Promise<void> {
    const turn = ++this.turn
    this.restarting ||= isActive(this.state.status)
    await this.halt()
    if (turn !== this.turn) return
    const { restarting } = this
    this.restarting = false
    whileStopped()
    if (restarting) await this.play()
  }

  private async halt(): Promise<void> {
    this.resumesLeft = 0
    this.dispatch({ type: 'stop', ready: this.state.inputId !== null })
    await this.closeSession()
  }

  private async checkAccess(): Promise<void> {
    const access = await this.env.queryAccess()
    this.hasAccess = access === 'granted'
    if (access === 'granted') await this.refreshDevices()
    else if (access === 'denied') this.fail(new AudioFailure('permission'))
    else this.dispatch({ type: 'permission-needed' })
  }

  private async refreshDevices(): Promise<void> {
    if (!this.hasAccess) return
    const refresh = ++this.refreshes
    let devices: DeviceInfo[]
    try {
      devices = await this.env.enumerateDevices()
    } catch (error) {
      // Only the audio process of the Mac app can fail here.
      if (refresh === this.refreshes) this.fail(error)
      return
    }
    if (refresh !== this.refreshes) return

    const inputs = listInputs(devices)
    const outputs = listOutputs(devices, this.env.canChooseOutput)
    const waiting = canStop(this.state.status)

    let input: AudioDevice | null
    if (waiting) {
      // Only the turntable that was playing may continue.
      input = this.current && findDevice(inputs, this.current)
      if (!input && this.current) inputs.push({ ...this.current, connected: false })
    } else {
      const chosen = this.inputChosen && this.input ? findDevice(inputs, this.input) : null
      input = chosen ?? preselectInput(inputs, this.input)
    }
    if (input) this.current = { id: input.id, label: input.label }

    // Only the exact output will do: another one may share its name.
    const output = this.output && outputs.find((d) => d.id === this.output?.id)
    // Keep a missing output selected: silently replacing it could play through the speakers.
    if (this.output && !output) outputs.push({ ...this.output, connected: false })

    const systemOutput = systemOutputLabel(devices)
    const moved = !this.output && systemOutput !== this.state.systemOutput
    this.patch({
      inputs,
      outputs,
      inputId: input?.id ?? null,
      outputId: this.output?.id ?? SYSTEM_DEFAULT,
      systemOutput,
    })
    if (moved && this.session) {
      // The system moved the sound to another device: what we know about the old one is void.
      this.dropouts = new DropoutMonitor()
      this.patch({ outputUnstable: false })
      this.session.refreshOutput()
    }

    if (isActive(this.state.status) && this.output && !output) {
      this.fail(new AudioFailure('output', 'the chosen output is gone'))
    } else if (isActive(this.state.status) && !input) {
      this.loseInput()
    } else {
      this.dispatch({ type: 'devices', ready: input !== null })
      if (this.state.status === 'input-lost' && input) await this.play()
    }
  }

  private handleReport(report: Report): void {
    const now = this.env.now()
    const seconds = Math.min(MAX_REPORT_GAP_SECONDS, (now - this.lastReportAt) / 1000)
    this.lastReportAt = now
    if (report.buffer?.buffering) {
      this.silentFor += seconds
      if (this.silentFor >= STALL_SECONDS) {
        this.loseInput()
        return
      }
    } else {
      this.silentFor = 0
      const peak = Math.max(report.left, report.right)
      const kind = this.monitor.update(peak, seconds)
      this.dispatch({ type: 'signal', kind })
    }
    const total = this.totals.add(report)
    this.log.add(total, this.sincePlay(now))
    const outputUnstable = this.dropouts.update(total.outputDropouts, seconds)
    if (outputUnstable !== this.state.outputUnstable) this.patch({ outputUnstable })
    for (const listener of this.reportListeners) listener(total)
  }

  private loseInput(): void {
    this.resumesLeft = RESUME_ATTEMPTS
    this.dispatch({ type: 'input-lost' })
    void this.closeSession()
    // It may already be back (a loose cable), or `devicechange` may have come first.
    this.retryLater()
  }

  private retryLater(): void {
    setTimeout(() => {
      if (this.state.status === 'input-lost') void this.refreshDevices()
    }, RESUME_DELAY_MS)
  }

  private fail(error: unknown): void {
    const failure = asFailure(error)
    void this.closeSession()
    if (failure.kind === 'permission') {
      this.hasAccess = false
      this.dispatch({ type: 'permission-denied' })
    } else if (failure.kind === 'output' && this.output) {
      this.dispatch({ type: 'output-lost' })
    } else if (this.resumesLeft > 0 && failure.kind.startsWith('input-')) {
      this.resumesLeft--
      this.dispatch({ type: 'input-lost' })
      this.retryLater()
    } else {
      this.patch({ failure: failure.kind })
      this.dispatch({ type: 'failed' })
    }
  }

  private async closeSession(): Promise<void> {
    const { session } = this
    this.session = null
    this.patch({ info: null, outputUnstable: false })
    await session?.close()
  }

  private dispatch(event: StatusEvent): void {
    const status = nextStatus(this.state.status, event)
    if (status === this.state.status) return
    this.log.change(status, this.state.status, this.sincePlay(this.env.now()))
    this.patch({ status })
  }

  private sincePlay(now: number): number {
    return (now - this.playedAt) / 1000
  }

  private patch(change: Partial<PlayerState>): void {
    this.state = { ...this.state, ...change }
    for (const listener of this.stateListeners) listener(this.state)
  }
}

function sinkIdOf(outputId: string): string {
  return outputId === SYSTEM_DEFAULT ? '' : outputId
}
