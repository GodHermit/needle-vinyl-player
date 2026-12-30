import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'
import { useView } from '../state/view'

export type PageFooterProps = ComponentProps<'footer'>

/** Centred credit line at the bottom of the page, like the reference site. */
export function PageFooter({ className, ...props }: PageFooterProps) {
  const dark = useView((s) => s.dark)
  return (
    <footer className={cn('mt-12 py-4 text-center', className)} {...props}>
      <p className="m-0">
        Made with{' '}
        <span role="img" aria-label="love">
          {/* An emoji keeps its own colour, and a black one cannot be seen on black. */}
          {dark ? '🤍' : '🖤'}
        </span>{' '}
        by{' '}
        <a
          href="https://olehproidakov.com"
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-sm outline-none focus-visible:decoration-2"
        >
          Oleh Proidakov
        </a>
        .
      </p>
    </footer>
  )
}
