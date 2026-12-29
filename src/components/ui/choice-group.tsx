import type { ComponentProps } from 'react'
import { ToggleGroup } from 'radix-ui'
import { cn } from '../../lib/cn'
import { focusRing } from './styles'

export interface ChoiceGroupProps
  extends Omit<ComponentProps<'div'>, 'defaultValue' | 'dir' | 'onChange'> {
  value: string
  onValueChange: (value: string) => void
  /** Turn it off when there are other controls between the items: Tab then visits everything in order. */
  rovingFocus?: boolean
}

/**
 * Large buttons of which one is always on. The arrow keys only move the focus (see `rovingFocus`); Space or Enter
 * chooses, so that walking past an output does not send the music there.
 */
export function ChoiceGroup({ value, onValueChange, ...props }: ChoiceGroupProps) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      // Radix sends '' when the active item is pressed again.
      onValueChange={(next) => next && onValueChange(next)}
      {...props}
    />
  )
}

export type ChoiceItemProps = ComponentProps<typeof ToggleGroup.Item>

export function ChoiceItem({ className, ...props }: ChoiceItemProps) {
  return (
    <ToggleGroup.Item
      className={cn(
        'flex h-16 min-w-0 cursor-pointer select-none items-center gap-3 rounded-md border border-border bg-bg px-4 text-left leading-6 text-fg transition-colors hover:border-border-strong hover:bg-surface disabled:cursor-not-allowed disabled:opacity-[.65]',
        'data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-fg data-[state=on]:hover:bg-primary-hover',
        focusRing,
        'data-[state=on]:focus-visible:shadow-[inset_0_0_0_2px_var(--bg)]',
        className,
      )}
      {...props}
    />
  )
}
