import type { ReactNode } from 'react'

export interface FloatingNoticeProps {
  /** Nothing is shown without it. */
  text: string | false | null
  /** The buttons after the text. */
  children: ReactNode
}

/** A message at the bottom of the window. It floats, so that nothing moves for it. */
export function FloatingNotice({ text, children }: FloatingNoticeProps) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-4 z-40 flex justify-center">
      {text && (
        <div className="pointer-events-auto flex items-center gap-4 rounded-md border border-border bg-bg py-2 pr-2 pl-4 shadow-menu">
          <span className="font-medium">{text}</span>
          <div className="flex gap-2">{children}</div>
        </div>
      )}
    </div>
  )
}
