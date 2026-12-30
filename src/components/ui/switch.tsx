import type { ComponentProps } from 'react'
import { Switch as SwitchPrimitive } from 'radix-ui'
import { cn } from '../../lib/cn'
import { focusRing } from './styles'

export type SwitchProps = ComponentProps<typeof SwitchPrimitive.Root>

/** On/off switch (Bootstrap `.form-switch`), filled when on. */
export function Switch({ className, ...props }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-muted bg-bg px-0.5 transition-colors data-[state=checked]:border-primary data-[state=checked]:bg-primary disabled:opacity-[.65] motion-reduce:transition-none',
        focusRing,
        // When on, its border already has the colour of the focus.
        'focus-visible:shadow-[0_0_0_2px_var(--bg),0_0_0_4px_var(--fg-emphasis)]',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-4 rounded-full bg-muted transition-[translate,background-color] data-[state=checked]:translate-x-5 data-[state=checked]:bg-primary-fg motion-reduce:transition-none" />
    </SwitchPrimitive.Root>
  )
}
