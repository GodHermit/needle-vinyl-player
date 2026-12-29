import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../lib/cn'
import { InfoTip } from './ui'

export interface SectionLabelProps extends ComponentProps<'h2'> {
  children: string
  /** Explanation shown in a "?" popover after the heading (kept out of the heading's name). */
  info: ReactNode
}

/** "Play through:" / "Events:" caption in the `.form-label` style. */
export function SectionLabel({ className, info, children, ...props }: SectionLabelProps) {
  return (
    <div className="flex items-center gap-1">
      <h2 className={cn('text-base leading-6 font-normal text-fg', className)} {...props}>
        {children}
      </h2>
      <InfoTip label={children.replace(/:\s*$/, '')} align="start">
        {info}
      </InfoTip>
    </div>
  )
}
