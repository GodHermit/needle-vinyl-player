import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'
import { focusRing } from './styles'

export type InputProps = ComponentProps<'input'>

/** `.form-control`: bordered 40px text field. */
export function Input({ className, ...props }: InputProps) {
  return (
    <input
      className={cn(
        'h-10 w-full min-w-0 rounded-md border border-border bg-bg px-3 py-1.5 text-base leading-6 font-medium text-fg transition-[border-color] placeholder:font-normal placeholder:text-muted hover:border-border-strong',
        focusRing,
        className,
      )}
      {...props}
    />
  )
}
