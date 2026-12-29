import { RotateCcwIcon } from 'lucide-react'
import { cn } from '../lib/cn'
import { player, usePlayer } from '../state'
import { DigitDrum } from './digit-drum'
import { Lamp } from './lamp'
import { Button, InfoTip } from './ui'

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`

/** Two drums (or more, after 99 minutes) joined like tape cells, with a caption below. */
function Digits({ value, tensBase, caption }: { value: number; tensBase?: number; caption: string }) {
  const digits = Array.from(String(value).padStart(2, '0'), Number)
  const last = digits.length - 1
  return (
    <div className="flex flex-col items-center">
      <div className="flex">
        {digits.map((digit, i) => (
          <DigitDrum
            // Counted from the right, so a digit keeps its drum when another one appears.
            key={last - i}
            digit={digit}
            base={i === last ? 10 : tensBase}
            className={cn(
              i > 0 && '-ml-0.5',
              i === 0 && '[&_[data-active]~*]:rounded-bl-md [&_div:first-child]:rounded-tl-md',
              i === last && '[&_[data-active]~*]:rounded-br-md [&_div:first-child]:rounded-tr-md',
            )}
          />
        ))}
      </div>
      <div className="mt-2 text-xs leading-4 text-muted">{caption}</div>
    </div>
  )
}

/** Hero: how long there has been sound, and a lamp that is lit while there is. */
export function ListeningTime({ className }: { className?: string }) {
  const listened = usePlayer((s) => s.listened)
  const lit = usePlayer((s) => s.status === 'playing' || s.status === 'low-signal')
  const minutes = Math.floor(listened / 60)
  const seconds = listened % 60

  return (
    <section aria-label="Listening time" className={cn('relative min-w-0', className)}>
      <div className="absolute top-1 right-0 z-[1] flex items-center">
        <InfoTip label="Listening time" align="end">
          <p>
            Minutes and seconds of music. The time stands still between tracks and when the record
            ends.
          </p>
          <p>The lamp is lit while there is sound.</p>
        </InfoTip>
      </div>
      <div className="mx-auto flex w-max items-start gap-2 py-1 sm:gap-4">
        <div
          role="timer"
          aria-label={`${plural(minutes, 'minute')} ${plural(seconds, 'second')}`}
          className="flex items-start gap-1.5 sm:gap-3"
        >
          <div aria-hidden="true" className="contents">
            <Digits value={minutes} caption="Minutes" />
            <div className="flex h-[128px] items-center text-2xl font-medium sm:h-[170px] sm:text-3xl">:</div>
            <Digits value={seconds} tensBase={6} caption="Seconds" />
          </div>
        </div>
        <div className="ml-3 flex h-[128px] items-center sm:ml-8 sm:h-[170px]">
          <Lamp lit={lit} className="size-20 sm:size-28" />
        </div>
      </div>
      <div className="mt-3 text-center">
        {/* Not `disabled`: pressing it would then drop the keyboard focus. */}
        <Button
          size="sm"
          aria-disabled={listened === 0}
          className="aria-disabled:cursor-not-allowed aria-disabled:border-border aria-disabled:bg-bg aria-disabled:opacity-[.65]"
          onClick={() => listened > 0 && player.resetListened()}
        >
          <RotateCcwIcon aria-hidden />
          Reset time
        </Button>
      </div>
    </section>
  )
}
