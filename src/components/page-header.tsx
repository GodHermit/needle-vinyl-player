import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

export type PageHeaderProps = ComponentProps<'header'>

/** Page title ("display-1") and the lead paragraph, centred like the reference site. */
export function PageHeader({ className, ...props }: PageHeaderProps) {
  return (
    <header className={cn('text-center', className)} {...props}>
      <h1 className="mt-0 mb-2 text-[calc(1.625rem+4.5vw)] leading-[1.2] font-light min-[1200px]:text-[5rem]">
        Needle
      </h1>
      <p className="mt-0 mb-4 text-xl font-light">Listen to your turntable through any output.</p>
    </header>
  )
}
