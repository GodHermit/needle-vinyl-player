import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'

export type BadgeProps = ComponentProps<'span'>

/** Small label (Bootstrap `.badge`, 4px radius). */
export function Badge({ className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-sm border border-border bg-surface px-1.5 py-0.5 text-xs leading-4 font-semibold whitespace-nowrap text-fg',
        className,
      )}
      {...props}
    />
  )
}
