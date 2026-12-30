import type { ComponentProps, ReactNode } from 'react'
import { XIcon } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { cn } from '../../lib/cn'
import { buttonVariants } from './variants'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger

export interface DialogContentProps extends Omit<ComponentProps<typeof DialogPrimitive.Content>, 'title'> {
  title: ReactNode
}

/** A window over the page, which waits behind it. Escape, the cross and a click beside it close it. */
export function DialogContent({ title, className, children, ...props }: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-3">
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'relative w-full max-w-lg rounded-md border border-border bg-bg p-5 text-fg shadow-menu outline-none sm:p-6',
            className,
          )}
          {...props}
        >
          <DialogPrimitive.Title className="mt-0 mr-12 mb-3 text-2xl font-light">{title}</DialogPrimitive.Title>
          {children}
          <DialogPrimitive.Close
            aria-label="Close"
            title="Close"
            className={buttonVariants({ className: 'absolute top-4 right-4 w-10 px-0 sm:top-5 sm:right-5' })}
          >
            <XIcon aria-hidden className="size-5" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Overlay>
    </DialogPrimitive.Portal>
  )
}
