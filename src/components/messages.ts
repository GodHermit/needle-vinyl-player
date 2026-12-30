import { displayName, inputKind, isBluetooth, mayFeedBack } from '../lib/audio/devices'
import type { AudioDevice } from '../lib/audio/devices'
import type { OutputSettings, OutputState, Way } from '../lib/audio/native-protocol'
import type { PlayerState } from '../lib/audio/player'
import type { FailureKind } from '../lib/audio/failure'
import { isFlat } from '../lib/audio/tone'
import type { CaptureWarning } from '../lib/audio/types'
import { DESKTOP } from '../platform'

/** All sentences the interface chooses between. Each says what is going on and what to do next. */

/** A refused permission is not here: it has a status of its own. */
const FAILURES: Record<Exclude<FailureKind, 'permission'>, string> = {
  'input-missing': 'The turntable is gone. Plug it in again, then press Play.',
  'input-busy': 'Another app is using the turntable. Close that app, then press Play.',
  'input-silent': 'The turntable sends no sound. Unplug it, plug it in again, then press Play.',
  output: 'The output did not start. Choose another one, then press Play.',
  unknown: `Something went wrong. Press Play to try again. If it fails again, ${DESKTOP ? 'restart Needle' : 'reload the page'}.`,
}

const deviceName = (devices: AudioDevice[], id: string | null) => devices.find((d) => d.id === id)?.label

function outputLostMessage({ outputs, outputId }: Pick<PlayerState, 'outputs' | 'outputId'>): string {
  const output = outputs.find((d) => d.id === outputId)
  const name = displayName(output?.label ?? 'The output')
  return output?.connected
    ? `${name} is not playing. Press Play to try again, or choose another output.`
    : `${name} is disconnected, so nothing plays. Connect it again or choose another output, then press Play.`
}

export function statusMessage(
  state: Pick<PlayerState, 'status' | 'failure' | 'outputs' | 'outputId'>,
): string {
  switch (state.status) {
    case 'needs-permission':
      if (state.failure === 'input-missing') {
        return 'No audio input found. Plug in the turntable, then press the button again.'
      }
      return state.failure
        ? 'The audio input did not open. Close other apps that use it, then press the button again.'
        : `Plug in the turntable, then allow audio input. ${DESKTOP ? 'macOS' : 'The browser'} will call it a microphone.`
    case 'permission-denied':
      return DESKTOP
        ? 'Audio input is blocked. In System Settings, open Privacy & Security, then Microphone, and allow Needle. Then restart Needle.'
        : 'Audio input is blocked. Allow the microphone for this site in the address bar and in System Settings, then press the button again.'
    case 'no-turntable':
      return 'No turntable found. Connect it by USB, or choose another input.'
    case 'ready':
      return 'Ready. Put a record on and press Play.'
    case 'starting':
      return 'Starting…'
    case 'playing':
      return 'Playing.'
    case 'quiet':
      return 'Quiet. Waiting for music.'
    case 'low-signal':
      return 'Very quiet. Check that the switch on the back of the turntable is set to LINE.'
    case 'input-lost':
      return 'The turntable is disconnected. Plug it in again and the music continues.'
    case 'output-lost':
      return outputLostMessage(state)
    case 'error':
      return FAILURES[state.failure === null || state.failure === 'permission' ? 'unknown' : state.failure]
  }
}

const PROCESSING: Partial<Record<CaptureWarning, string>> = {
  'echo-cancellation': 'echo cancellation',
  'noise-suppression': 'noise suppression',
  'auto-gain': 'automatic volume',
  'voice-isolation': 'voice isolation',
}

/** Warnings about the chosen input, shown under it. */
export function inputNotices(state: Pick<PlayerState, 'inputs' | 'inputId' | 'info'>): string[] {
  const label = deviceName(state.inputs, state.inputId)
  const notices: string[] = []
  if (label !== undefined && inputKind(label) === 'bluetooth') {
    notices.push('Using this microphone drops the headphones to call quality. Choose the turntable instead.')
  } else if (label !== undefined && inputKind(label) === 'microphone') {
    notices.push('This is a microphone, not a turntable.')
  }
  const warnings = state.info?.warnings ?? []
  const processing = warnings.flatMap((warning) => PROCESSING[warning] ?? [])
  if (processing.length > 0) {
    const advice = warnings.includes('voice-isolation')
      ? 'Set the macOS microphone mode to Standard.'
      : DESKTOP
        ? 'Restart Needle.'
        : 'Try another browser, such as Chrome.'
    notices.push(`Something still changes the sound: ${processing.join(', ')}. ${advice}`)
  }
  if (warnings.includes('mono')) notices.push('This input is mono, so both sides play the same.')
  return notices
}

/** Warnings about the chosen output, shown under it. */
export function outputNotices(
  state: Pick<PlayerState, 'inputs' | 'inputId' | 'outputs' | 'outputId' | 'systemOutput' | 'outputUnstable'>,
): string[] {
  const input = deviceName(state.inputs, state.inputId)
  const chosen = deviceName(state.outputs, state.outputId) ?? ''
  const output = state.outputId === 'default' ? (state.systemOutput ?? chosen) : chosen
  const notices: string[] = []
  if (input !== undefined && mayFeedBack(input, output)) {
    notices.push('The microphone may hear the speakers and howl. Use headphones.')
  }
  if (state.outputUnstable) {
    notices.push(
      isBluetooth(output)
        ? 'This output keeps cutting out. Move it closer, or disconnect other Bluetooth devices.'
        : 'This output keeps cutting out. Close busy apps, or choose another output.',
    )
  }
  return notices
}

/** What the chosen way means for the rest of the Mac. */
export function wayNotice(wanted: Way, state: Pick<OutputState, 'way'> | null, name: string): string[] {
  if (wanted === 'spatial') return ['Choose Fixed or Head Tracked in the sound menu of your Mac.']
  if (wanted === 'direct') return []
  return state?.way === 'direct'
    ? [`${name} cannot be used by one app alone, so it plays directly.`]
    : [`Other apps are silent on ${name} while a record plays.`]
}

/** What is done to the music on its way, in words. Every "unchanged" in here has to be true. */
export function describePath(
  { info, tone, volume }: Pick<PlayerState, 'info' | 'tone' | 'volume'>,
  { ownVolume }: Pick<OutputSettings, 'ownVolume'>,
  state: OutputState | null,
) {
  if (!info || !state?.way) return null
  // Told by the engine, not concluded from the settings.
  const quieter = state.gain !== null && state.gain !== 1
  const ownSlider = ownVolume && state.volume !== null
  const changes = [
    !isFlat(tone) && 'Changes the sound',
    quieter && (ownSlider ? 'Turns it down' : `Volume ${volume}%`),
    state.mono && 'Mixes both sides',
  ].filter((change) => change !== false)
  const converted = info.outputRate !== info.inputRate
  let summary = 'Every sample reaches the output unchanged.'
  if (state.way === 'spatial') summary = 'macOS changes the sound for Spatial Audio.'
  else if (!isFlat(tone) || quieter) summary = 'Needle changes the sound the way you set it.'
  else if (state.mono) summary = 'The output has one speaker, so both sides are mixed into one.'
  else if (converted) summary = 'Only the sample rate is converted.'
  return { needle: changes.join(', ') || 'Changes nothing', converted, summary }
}
