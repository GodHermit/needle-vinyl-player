import { useId } from 'react'
import type { ReactNode } from 'react'
import { AudioLinesIcon, HeadphonesIcon, LockIcon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { SYSTEM_DEFAULT, displayName, splitName } from '../lib/audio/devices'
import type { Way } from '../lib/audio/native-protocol'
import { usePlayer } from '../state'
import { withNames, useLooks } from '../state/looks'
import { possibleWay, setOutputSettings, setOwnVolume, useOutput } from '../state/output-settings'
import { describePath, wayNotice } from './messages'
import { Notices } from './notices'
import { SectionLabel } from './section-label'
import { ChoiceGroup, ChoiceItem, InfoTip, Label, Slider, Switch } from './ui'

// Controls that only the Mac app with its own audio engine has.

const WAY_LOOKS = {
  direct: { Icon: AudioLinesIcon, name: 'Direct', detail: 'Next to other apps' },
  spatial: { Icon: HeadphonesIcon, name: 'Spatial Audio', detail: 'macOS adds the room' },
  exclusive: { Icon: LockIcon, name: 'Exclusive', detail: 'No other app plays' },
} satisfies Record<Way, unknown>

const kilohertz = (rate: number) => `${rate / 1000} kHz`

/** What the chosen output is called; "System default" by the device behind it. */
function useOutputName(): string {
  const looks = useLooks()
  return usePlayer((s) => {
    const output = withNames(s.outputs, looks).find((d) => d.id === s.outputId)
    const label = s.outputId === SYSTEM_DEFAULT ? s.systemOutput : output?.label
    return label ? splitName(label).name : 'The output'
  })
}

/** How the music reaches the output, right below the outputs. */
export function WayChoice({ className }: { className?: string }) {
  const headingId = useId()
  const outputId = usePlayer((s) => s.outputId)
  const { settings, state } = useOutput()
  const name = useOutputName()
  const way = possibleWay(settings.way, outputId)
  return (
    <section aria-labelledby={headingId} className={className}>
      <SectionLabel
        id={headingId}
        info={
          <dl>
            <dt>Direct</dt>
            <dd>The music as it is. Other apps can play at the same time.</dd>
            <dt>Spatial Audio</dt>
            <dd>
              macOS places the music around you, on AirPods and some other headphones. It changes the sound and adds a
              little delay.
            </dd>
            <dt>Exclusive</dt>
            <dd>
              Needle has the output for itself, and other apps are silent there until you press Stop. It needs an output
              of your choice, not “System default”.
            </dd>
          </dl>
        }
      >
        Play it as:
      </SectionLabel>
      <ChoiceGroup
        aria-labelledby={headingId}
        value={way}
        onValueChange={(next) => setOutputSettings({ way: next as Way })}
        className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        {(Object.keys(WAY_LOOKS) as Way[]).map((value) => {
          const { Icon, name, detail } = WAY_LOOKS[value]
          const possible = possibleWay(value, outputId) === value
          return (
            <ChoiceItem key={value} value={value} disabled={!possible} className="h-14">
              <Icon aria-hidden className="size-5" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{name}</span>
                <span className="block truncate text-sm leading-5 opacity-75">
                  {possible ? detail : 'Choose an output first'}
                </span>
              </span>
            </ChoiceItem>
          )
        })}
      </ChoiceGroup>
      <Notices>{wayNotice(way, state, name)}</Notices>
      {way === 'spatial' && (
        <div className="mt-4">
          <SwitchRow
            label="Left and right from the sides"
            text={settings.sides ? 'As if one speaker stood on each side of you.' : 'As if two speakers stood in front of you.'}
            info={
              <>
                <p>
                  On, the left side of the record comes from your left and the right side from your right. Off, both come
                  from in front of you, as macOS does it with stereo.
                </p>
                <p>What both sides play, often the voice, is in the middle either way.</p>
              </>
            }
            checked={settings.sides}
            onChange={(sides) => setOutputSettings({ sides })}
          />
        </div>
      )}
    </section>
  )
}

function SwitchRow({
  label,
  text,
  info,
  checked,
  onChange,
}: {
  label: string
  text: string
  info: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="min-w-0">
        <span className="flex items-center gap-1">
          <Label htmlFor={id} className="mb-0 cursor-pointer">
            {label}
          </Label>
          <InfoTip label={label}>{info}</InfoTip>
        </span>
        <p className="text-sm leading-5 text-muted">{text}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} className="mt-0.5" />
    </div>
  )
}

export function OutputSwitches() {
  const { settings, state } = useOutput()
  const inputRate = usePlayer((s) => s.info?.inputRate)
  const name = useOutputName()

  let matchText = 'The output takes over the sample rate of the turntable.'
  if (!settings.matchRate) matchText = 'The output keeps its own sample rate.'
  else if (inputRate && state) {
    matchText =
      state.rate === inputRate
        ? `The output runs at ${kilohertz(inputRate)}, like the turntable.`
        : `${name} stays at ${kilohertz(state.rate)}, so macOS converts the music.`
  }
  let volumeText = 'The slider makes the music quieter inside Needle.'
  if (settings.ownVolume) {
    volumeText =
      state?.volume === null && state.rate > 0
        ? `${name} has no volume of its own, so the slider works inside Needle.`
        : `The slider turns ${name} itself up and down.`
  }
  return (
    <div>
      <SwitchRow
        label="Match the sample rate"
        text={matchText}
        info={
          <>
            <p>
              Sets the output to the sample rate of the turntable while a record plays, so that no sample has to be
              calculated anew.
            </p>
            <p>When you press Stop, the output gets its old sample rate back.</p>
          </>
        }
        checked={settings.matchRate}
        onChange={(matchRate) => setOutputSettings({ matchRate })}
      />
      <SwitchRow
        label="Use the volume of the output"
        text={volumeText}
        info={
          <>
            <p>
              The volume slider then moves the volume of the headphones or speakers, and Needle passes the music on at
              full level.
            </p>
            <p>This also changes the volume of other apps on that output.</p>
          </>
        }
        checked={settings.ownVolume}
        onChange={(ownVolume) => setOutputSettings({ ownVolume })}
      />
    </div>
  )
}

/** From the turntable to the output, at a glance. */
export function SoundPath() {
  const { settings, state } = useOutput()
  const name = useOutputName()
  const player = usePlayer(useShallow(({ info, tone, volume }) => ({ info, tone, volume })))
  const input = usePlayer((s) => s.inputs.find((d) => d.id === s.inputId)?.label)
  const path = describePath(player, settings, state)
  const { info } = player
  const way = state?.way && state.way !== 'direct' ? `, ${WAY_LOOKS[state.way].name}` : ''
  const steps = [
    { stage: 'Turntable', what: input ? displayName(input) : '–', rate: info?.inputRate },
    { stage: 'Needle', what: path?.needle ?? '–', rate: info?.contextRate },
    { stage: 'Output', what: `${name}${way}`, rate: info?.outputRate },
  ]
  return (
    <section>
      <SectionLabel
        info={
          <>
            <p>What really happens to the music between the turntable and the output, while a record plays.</p>
            <p>Bluetooth compresses it once more after that.</p>
          </>
        }
      >
        The way of the sound:
      </SectionLabel>
      <ol className="mt-2 rounded-md border border-border">
        {steps.map(({ stage, what, rate }) => (
          <li key={stage} className="flex items-baseline gap-3 border-b border-border px-3 py-2 last:border-b-0">
            <span className="w-20 shrink-0 text-muted">{stage}</span>
            <span className="min-w-0 flex-1 truncate font-medium">{what}</span>
            <span className="shrink-0 text-sm tabular-nums">
              {rate ? `${kilohertz(rate)}${stage === 'Output' && path?.converted ? ', converted' : ''}` : '–'}
            </span>
          </li>
        ))}
      </ol>
      {path && <p className="mt-2 text-sm font-medium">{path.summary}</p>}
    </section>
  )
}

/** The slider for the volume of the output itself; `children` when Needle does it. */
export function OwnVolume({ children }: { children: ReactNode }) {
  const { settings, state } = useOutput()
  if (!settings.ownVolume || !state || state.volume === null) return children
  const percent = Math.round(state.volume * 100)
  return (
    <div className="flex min-w-0 flex-1 items-center gap-4">
      <span className="flex items-center gap-1">
        Volume:
        <InfoTip label="Volume">
          This is the volume of the output itself, the same as in the sound menu of your Mac. To use the volume of Needle
          instead, switch off “Use the volume of the output” under “Show details”.
        </InfoTip>
      </span>
      <Slider aria-label="Volume" value={[percent]} onValueChange={([value]) => setOwnVolume(value)} />
      <span className="w-12 shrink-0 text-right tabular-nums">{percent}%</span>
    </div>
  )
}
