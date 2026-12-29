import { PlayIcon, SquareIcon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { displayName } from '../lib/audio/devices'
import { canStop, isPlaying } from '../lib/audio/status'
import { cn } from '../lib/cn'
import { player, usePlayer } from '../state'
import { useLooks, withNames } from '../state/looks'
import { Equalizer } from './equalizer'
import { inputNotices, statusMessage } from './messages'
import { Notices } from './notices'
import { Button, Field, InfoTip, SimpleSelect, Slider } from './ui'

function Turntable() {
  const { inputs, inputId } = usePlayer(useShallow(({ inputs, inputId }) => ({ inputs, inputId })))
  const notices = usePlayer(useShallow(inputNotices))
  return (
    <Field
      className="sm:col-start-1 sm:row-start-1"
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
        options={inputs.map(({ id, label, connected }) => ({
          value: id,
          label: connected ? displayName(label) : `${displayName(label)} (not connected)`,
          disabled: !connected,
        }))}
        disabled={inputs.length === 0}
      />
      <Notices>{notices}</Notices>
    </Field>
  )
}

/**
 * What is going on and what to do next, in one sentence. Large and in place of the equalizer while
 * nothing plays; small and out of its way while something does.
 */
function StatusMessage() {
  const looks = useLooks()
  const message = usePlayer((s) => statusMessage({ ...s, outputs: withNames(s.outputs, looks) }))
  const playing = usePlayer((s) => isPlaying(s.status))
  return (
    <p
      role="status"
      className={cn(
        playing
          ? 'text-center text-sm font-medium sm:col-start-2 sm:row-start-1 sm:self-end sm:pb-2.5 sm:text-right'
          : 'z-10 col-start-1 row-start-2 max-w-2xl place-self-center bg-bg px-5 py-2 text-center text-xl font-light text-balance sm:col-end-3 sm:text-2xl',
      )}
    >
      {message}
    </p>
  )
}

function PlayButton() {
  const needsAccess = usePlayer((s) => s.status === 'needs-permission' || s.status === 'permission-denied')
  const stoppable = usePlayer((s) => canStop(s.status))
  const hasInput = usePlayer((s) => s.inputId !== null)
  const look = { variant: 'primary', size: 'lg', className: 'w-full sm:w-52' } as const
  if (needsAccess) {
    return (
      <Button {...look} onClick={() => void player.requestAccess()}>
        Allow audio input
      </Button>
    )
  }
  if (stoppable) {
    return (
      <Button {...look} onClick={() => void player.stop()}>
        <SquareIcon aria-hidden className="size-5" />
        Stop
      </Button>
    )
  }
  return (
    <Button {...look} disabled={!hasInput} onClick={() => void player.play()}>
      <PlayIcon aria-hidden className="size-5" />
      Play
    </Button>
  )
}

function Volume() {
  const volume = usePlayer((s) => s.volume)
  return (
    <div className="flex min-w-0 flex-1 items-center gap-4">
      <span className="flex items-center gap-1">
        Volume:
        <InfoTip label="Volume">
          At 100%, and with the Flat sound, the music stays exactly as loud as it came in. For the best quality, keep
          it there and use the volume of your headphones or speakers.
        </InfoTip>
      </span>
      <Slider aria-label="Volume" value={[volume]} onValueChange={([value]) => player.setVolume(value)} />
      <span className="w-12 shrink-0 text-right tabular-nums">{volume}%</span>
    </div>
  )
}

/** The player: what comes in, what it sounds like right now, and the two controls that matter. */
export function PlayerPanel({ className }: { className?: string }) {
  return (
    <section
      aria-label="Player"
      className={cn(
        'grid grid-cols-1 gap-5 rounded-md border border-border p-4 sm:grid-cols-2 sm:gap-6 sm:p-6',
        className,
      )}
    >
      <Turntable />
      <Equalizer className="col-start-1 row-start-2 h-40 sm:col-end-3 sm:h-52" />
      <StatusMessage />
      <div className="flex flex-col gap-5 sm:col-span-2 sm:row-start-3 sm:flex-row sm:items-center sm:gap-8">
        <PlayButton />
        <Volume />
      </div>
    </section>
  )
}
