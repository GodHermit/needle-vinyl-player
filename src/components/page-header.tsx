import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'
import { DESKTOP } from '../platform'
import { useView } from '../state/view'

export type PageHeaderProps = ComponentProps<'header'>

const STEPS = [
  { title: 'Plug in', text: 'Connect the turntable by USB and allow audio input.' },
  { title: 'Choose an output', text: 'Your headphones or speakers. You can change it while a record plays.' },
  { title: 'Press Play', text: 'The sound comes slightly late, to smooth out small gaps.' },
]

/** Page title ("display-1"), the lead and, unless switched off, the instructions; centred like the reference site. */
export function PageHeader({ className, ...props }: PageHeaderProps) {
  const instructions = useView((s) => s.instructions)
  return (
    <header className={cn('text-center', className)} {...props}>
      <h1 className="mt-0 mb-2 text-[calc(1.625rem+4.5vw)] leading-[1.2] font-light min-[1200px]:text-[5rem]">
        Needle
      </h1>
      <p className="mt-0 mb-4 text-xl font-light text-balance">Your USB turntable, on any speakers or headphones.</p>
      {instructions && (
        <div className="text-balance text-muted">
          <p className="mx-auto mt-0 mb-6 max-w-2xl">
            A computer does not play a USB turntable by itself. Needle passes the music on to the headphones or speakers you
            choose, wired or Bluetooth.
          </p>
          <ol className="mx-auto mt-0 mb-6 grid max-w-3xl gap-x-8 gap-y-4 sm:grid-cols-3">
            {STEPS.map(({ title, text }, i) => (
              <li key={title}>
                <h2 className="m-0 text-base font-semibold text-fg">
                  {i + 1}. {title}
                </h2>
                <p className="m-0 text-sm">{text}</p>
              </li>
            ))}
          </ol>
          <p className="m-0 text-sm">
            {DESKTOP
              ? 'Everything happens on your Mac. The music is not recorded or sent over the internet.'
              : 'Everything happens in your browser. Nothing is recorded or sent over the internet.'}
          </p>
        </div>
      )}
    </header>
  )
}
