import type { ReactNode } from 'react'
import { PlayIcon, SquareIcon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { displayName } from '../lib/audio/devices'
import type { AudioDevice } from '../lib/audio/devices'
import { isActive } from '../lib/audio/status'
import { cn } from '../lib/cn'
import { player, usePlayer } from '../state'
import { inputNotices, outputNotices } from './messages'
import { Button, Field, Kbd, SimpleSelect, Slider } from './ui'

const optionsOf = (devices: AudioDevice[]) =>
  devices.map((device) => ({
    value: device.id,
    label: displayName(device.connected ? device.label : `${device.label} (not connected)`),
    disabled: !device.connected,
  }))

/** Warnings below a select. The region stays in the page so that new ones are announced. */
function Notices({ children }: { children: string[] }) {
  return (
    <div aria-live="polite">
      {children.map((notice) => (
        <p key={notice} className="mt-1 text-sm font-medium text-fg">
          {notice}
        </p>
      ))}
    </div>
  )
}

function TurntableField() {
  const { inputs, inputId } = usePlayer(useShallow(({ inputs, inputId }) => ({ inputs, inputId })))
  const notices = usePlayer(useShallow(inputNotices))
  return (
    <Field
      label="Turntable:"
      htmlFor="turntable"
      info={
        <>
          <p>The turntable usually appears as “USB Audio CODEC”. Needle picks it by itself.</p>
          <p>Microphones are listed too, but never picked for you.</p>
        </>
      }
    >
      <SimpleSelect
        id="turntable"
        placeholder={inputs.length === 0 ? 'None yet' : 'Choose an input'}
        value={inputId ?? ''}
        onValueChange={(id) => void player.selectInput(id)}
        options={optionsOf(inputs)}
        disabled={inputs.length === 0}
      />
      <Notices>{notices}</Notices>
    </Field>
  )
}

function OutputField() {
  const { outputs, outputId, systemOutput } = usePlayer(
    useShallow(({ outputs, outputId, systemOutput }) => ({ outputs, outputId, systemOutput })),
  )
  const notices = usePlayer(useShallow(outputNotices))
  let hint: ReactNode
  if (!player.canChooseOutput) hint = 'This browser cannot choose an output. Change it in the system’s sound settings.'
  else if (outputId === 'default' && systemOutput) hint = `Now: ${displayName(systemOutput)}`
  return (
    <Field
      label="Output:"
      htmlFor="output"
      hint={hint}
      info={
        <>
          <p>Where the music plays. You can change it while a record is on.</p>
          <p>
            “System default” follows the Mac. Any other choice is kept: if that device disappears,
            the sound stops instead of moving to the speakers.
          </p>
        </>
      }
    >
      <SimpleSelect
        id="output"
        value={outputId}
        onValueChange={(id) => void player.selectOutput(id)}
        options={optionsOf(outputs)}
        disabled={!player.canChooseOutput}
      />
      <Notices>{notices}</Notices>
    </Field>
  )
}

function PlayField() {
  const needsAccess = usePlayer((s) => s.status === 'needs-permission' || s.status === 'permission-denied')
  const active = usePlayer((s) => isActive(s.status) || s.status === 'input-lost')
  const hasInput = usePlayer((s) => s.inputId !== null)

  let button = (
    <Button variant="primary" className="w-full" disabled={!hasInput} onClick={() => void player.play()}>
      <PlayIcon aria-hidden />
      Play
    </Button>
  )
  if (needsAccess) {
    button = (
      <Button variant="primary" className="w-full" onClick={() => void player.requestAccess()}>
        Allow audio input
      </Button>
    )
  } else if (active) {
    button = (
      <Button variant="primary" className="w-full" onClick={() => void player.stop()}>
        <SquareIcon aria-hidden />
        Stop
      </Button>
    )
  }
  return (
    <Field
      label="Music:"
      info="Play listens to the turntable and sends the sound to the output. Nothing is recorded or uploaded."
      hint={
        needsAccess ? undefined : (
          <span className="pointer-coarse:hidden">
            <Kbd>Space</Kbd> plays and stops
          </span>
        )
      }
    >
      {button}
    </Field>
  )
}

function VolumeField() {
  const volume = usePlayer((s) => s.volume)
  return (
    <Field
      label="Volume:"
      info="At 100% Needle leaves the sound exactly as loud as it came in. For the best quality, keep it there and use the volume of your headphones or speakers."
    >
      <div className="flex h-10 items-center gap-4">
        <Slider
          aria-label="Volume"
          value={[volume]}
          onValueChange={([value]) => player.setVolume(value)}
        />
        <span className="w-12 shrink-0 text-right tabular-nums">{volume}%</span>
      </div>
    </Field>
  )
}

/** Devices on the left, playing and volume on the right. */
export function Controls({ className }: { className?: string }) {
  return (
    <section aria-label="Controls" className={cn('grid gap-6 lg:grid-flow-col lg:grid-cols-2 lg:grid-rows-[auto_auto]', className)}>
      <TurntableField />
      <OutputField />
      <PlayField />
      <VolumeField />
    </section>
  )
}
