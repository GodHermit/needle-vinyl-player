import { Slider as SliderPrimitive } from 'radix-ui'
import { cn } from '../../lib/cn'

export interface FaderProps {
  /** For screen readers, which say it together with `text`. */
  label: string
  text: string
  value: number
  /** Goes from -range to range. */
  range: number
  onValueChange: (value: number) => void
  className?: string
}

/** Upright slider without a track: a point to drag. It tells its value once it is moved or touched. */
export function Fader({ label, text, value, range, onValueChange, className }: FaderProps) {
  return (
    <SliderPrimitive.Root
      orientation="vertical"
      // The centre of the handle is the value.
      thumbAlignment="center"
      min={-range}
      max={range}
      value={[value]}
      onValueChange={([next]) => onValueChange(next)}
      className={cn(
        'group/fader flex cursor-grab touch-none justify-center select-none active:cursor-grabbing',
        className,
      )}
    >
      <SliderPrimitive.Thumb
        aria-label={label}
        aria-valuetext={text}
        className={cn(
          'relative block size-4 rounded-full border-3 bg-bg shadow-cell transition-[scale,background-color,border-color] outline-none group-hover/fader:scale-125 group-hover/fader:border-accent focus-visible:scale-125 focus-visible:border-accent focus-visible:bg-accent group-active/fader:bg-accent motion-reduce:transition-none sm:size-5',
          value === 0 ? 'border-muted' : 'border-accent',
        )}
      />
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute rounded-sm bg-bg/80 px-1 text-xs leading-4 font-semibold whitespace-nowrap text-accent tabular-nums sm:text-sm sm:leading-4',
          value === 0 && 'opacity-0 group-hover/fader:opacity-100 group-has-focus-visible/fader:opacity-100 group-active/fader:opacity-100',
        )}
        // On the outer side of the handle, where the line does not pass.
        style={
          value < 0
            ? { top: `calc(${50 - (value / range) * 50}% + 0.75rem)` }
            : { bottom: `calc(${50 + (value / range) * 50}% + 0.75rem)` }
        }
      >
        {text.replace(' dB', '')}
      </span>
    </SliderPrimitive.Root>
  )
}
