import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'

export type KbdProps = ComponentProps<'kbd'>

/** Keyboard key hint: a bordered key cap. */
export function Kbd({ className, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        'inline-flex min-w-[1.5em] items-center justify-center rounded-sm border border-border bg-surface px-1.5 py-px font-mono text-[0.8125em] leading-normal font-medium text-fg shadow-[inset_0_-1px_0_var(--border)]',
        className,
      )}
      {...props}
    />
  )
}
