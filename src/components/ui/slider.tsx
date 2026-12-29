import type { ComponentProps } from 'react'
import { Slider as SliderPrimitive } from 'radix-ui'
import { cn } from '../../lib/cn'

export type SliderProps = ComponentProps<typeof SliderPrimitive.Root>

/** Range slider with a grey track, black range and black thumb. */
export function Slider({ className, 'aria-label': ariaLabel, ...props }: SliderProps) {
  return (
    <SliderPrimitive.Root
      className={cn(
        'relative flex h-5 w-full touch-none select-none items-center data-disabled:opacity-[.65]',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-surface-2">
        <SliderPrimitive.Range className="absolute h-full rounded-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={ariaLabel}
        className="block size-4 cursor-grab rounded-full border-2 border-bg bg-primary shadow-cell transition-transform outline-none hover:scale-110 focus-visible:scale-125 active:scale-125 active:cursor-grabbing data-disabled:cursor-not-allowed"
      />
    </SliderPrimitive.Root>
  )
}
