import { useId } from 'react'
import { MonitorSpeakerIcon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { SYSTEM_DEFAULT, findDevice, splitName } from '../lib/audio/devices'
import type { AudioDevice } from '../lib/audio/devices'
import { cn } from '../lib/cn'
import { engineLink, player, usePlayer } from '../state'
import { findLook, setLook, useLooks } from '../state/looks'
import type { SavedLook } from '../state/looks'
import { DESKTOP } from '../platform'
import { DeviceEditor } from './device-editor'
import { DEVICE_ICONS, guessIcon, isDeviceIcon } from './device-icons'
import { outputNotices } from './messages'
import { WayChoice } from './native-output'
import { Notices } from './notices'
import { SectionLabel } from './section-label'
import { ChoiceGroup, ChoiceItem } from './ui'

function describe(output: AudioDevice, outputs: AudioDevice[], systemOutput: string | null, looks: SavedLook[]) {
  const { id, label, connected } = output
  if (id === SYSTEM_DEFAULT) {
    // Chrome tells only its name.
    const now = systemOutput && (findDevice(outputs, { id: '', label: systemOutput }) ?? { id: '', label: systemOutput })
    return {
      Icon: MonitorSpeakerIcon,
      name: 'System default',
      detail: now ? `Now ${findLook(now, outputs, looks)?.name.trim() || splitName(now.label).name}` : 'Follows the system',
    }
  }
  const own = splitName(label)
  const look = findLook(output, outputs, looks) ?? { name: '', icon: null }
  const icon = isDeviceIcon(look.icon) ? look.icon : guessIcon(label)
  const name = look.name.trim() || own.name
  return {
    Icon: DEVICE_ICONS[icon].Icon,
    name,
    detail: connected ? (own.kind ?? 'Connected') : 'Not connected',
    editor: { name, ownName: own.name, icon, look },
  }
}

/** Every output as a button: one click moves the music there. */
export function Outputs({ className }: { className?: string }) {
  const headingId = useId()
  const { outputs, outputId, systemOutput, asked } = usePlayer(
    useShallow((s) => ({
      outputs: s.outputs,
      outputId: s.outputId,
      systemOutput: s.systemOutput,
      asked: s.status !== 'needs-permission' && s.status !== 'permission-denied',
    })),
  )
  const looks = useLooks()
  const notices = usePlayer(useShallow(outputNotices))
  let hint = ''
  if (!player.canChooseOutput) hint = 'This browser cannot choose an output. Change it in the system’s sound settings.'
  else if (!asked) hint = 'Your other outputs appear here once audio input is allowed.'

  return (
    <section aria-labelledby={headingId} className={cn('min-w-0', className)}>
      <SectionLabel
        id={headingId}
        info={
          <>
            <p>Where the music plays. You can change it while a record is on.</p>
            <p>
              “System default” follows the system’s sound settings. Any other choice is kept: if that device disappears,
              the sound stops instead of moving to the speakers.
            </p>
          </>
        }
      >
        Play through:
      </SectionLabel>
      <ChoiceGroup
        aria-labelledby={headingId}
        rovingFocus={false}
        value={outputId}
        onValueChange={(id) => void player.selectOutput(id)}
        className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3"
      >
        {outputs.map((output) => {
          const { Icon, name, detail, editor } = describe(output, outputs, systemOutput, looks)
          return (
            <div key={output.id} className="group relative">
              <ChoiceItem
                value={output.id}
                disabled={!output.connected}
                className={cn(
                  'w-full',
                  // Room for the pencil, only while it shows.
                  editor && 'group-hover:pr-12 group-has-focus-visible:pr-12 group-has-data-[state=open]:pr-12 pointer-coarse:pr-12',
                )}
              >
                <Icon aria-hidden className="size-6" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{name}</span>
                  <span className="block truncate text-sm leading-5 opacity-75">{detail}</span>
                </span>
              </ChoiceItem>
              {editor && (
                <DeviceEditor
                  {...editor}
                  onChange={(look) => setLook(output, outputs, look)}
                  className={cn(
                    'absolute top-3 right-2 opacity-0 transition-opacity group-has-focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100',
                    output.id === outputId ? 'text-primary-fg focus-visible:border-primary-fg' : 'text-muted hover:text-fg',
                  )}
                />
              )}
            </div>
          )
        })}
      </ChoiceGroup>
      {hint && <p className="mt-2 text-sm text-muted">{hint}</p>}
      <Notices>{notices}</Notices>
      {DESKTOP && engineLink && <WayChoice className="mt-6" />}
    </section>
  )
}
