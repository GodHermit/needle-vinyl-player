import type { ComponentProps } from 'react'
import { cellVariants } from './variants'

export interface CellProps extends ComponentProps<'div'> {
  /** Active cell: black border + shadow, raised above neighbours. */
  active?: boolean
}

/** The tape cell: 58×58, grey border, big centred letter. */
export function Cell({ className, active = false, ...props }: CellProps) {
  return (
    <div
      data-active={active ? '' : undefined}
      className={cellVariants({ active, className })}
      {...props}
    />
  )
}
