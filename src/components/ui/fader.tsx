import { Slider as SliderPrimitive } from 'radix-ui'

export interface FaderProps {
  label: string
  /** The value in words, for the screen and for screen readers. */
  text: string
  value: number
  /** Goes from -range to range. */
  range: number
  onValueChange: (value: number) => void
}

/** Upright slider with its zero in the middle; the black bar grows from there, up or down. */
export function Fader({ label, text, value, range, onValueChange }: FaderProps) {
  const height = (Math.abs(value) / range) * 50
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-sm leading-5">
      <span aria-hidden className="font-medium whitespace-nowrap tabular-nums">
        {text}
      </span>
      <SliderPrimitive.Root
        orientation="vertical"
        min={-range}
        max={range}
        value={[value]}
        onValueChange={([next]) => onValueChange(next)}
        className="relative flex h-40 w-10 cursor-pointer touch-none justify-center select-none"
      >
        <SliderPrimitive.Track className="relative h-full w-2 rounded-full bg-surface-2">
          <span
            className="absolute inset-x-0 rounded-full bg-primary"
            style={value > 0 ? { bottom: '50%', height: `${height}%` } : { top: '50%', height: `${height}%` }}
          />
          <span className="absolute top-1/2 -left-1.5 h-0.5 w-5 -translate-y-1/2 bg-border-strong" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={label}
          aria-valuetext={text}
          className="block size-5 cursor-grab rounded-full border-2 border-bg bg-primary shadow-cell transition-transform outline-none hover:scale-110 focus-visible:scale-125 active:cursor-grabbing"
        />
      </SliderPrimitive.Root>
      <span aria-hidden className="whitespace-nowrap text-muted">
        {label}
      </span>
    </div>
  )
}
