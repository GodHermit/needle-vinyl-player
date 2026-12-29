import type { ComponentProps, ReactNode } from 'react'
import { Label as LabelPrimitive } from 'radix-ui'
import { cn } from '../../lib/cn'
import { InfoTip } from './info-tip'

export type LabelProps = ComponentProps<typeof LabelPrimitive.Root>

/** Bootstrap `.form-label` ("Alphabet:" style): normal weight, mb-2. */
export function Label({ className, ...props }: LabelProps) {
  return (
    <LabelPrimitive.Root
      className={cn('mb-2 inline-block font-normal text-fg select-none', className)}
      {...props}
    />
  )
}

export interface FieldProps extends Omit<ComponentProps<'div'>, 'children'> {
  /** Label text, e.g. "Turntable:". */
  label: string
  /** id of the control the label points at. */
  htmlFor?: string
  /** Muted helper text below the control. */
  hint?: ReactNode
  /** Explanation shown in a "?" popover right after the label. */
  info?: ReactNode
  children?: ReactNode
}

/** Label + control + optional hint, stacked like a Bootstrap form group. */
export function Field({ className, label, htmlFor, hint, info, children, ...props }: FieldProps) {
  return (
    <div className={cn('flex min-w-0 flex-col', className)} {...props}>
      <span className="mb-2 inline-flex items-center gap-1">
        {/* Without an id there is nothing a <label> could point at. */}
        {htmlFor ? (
          <Label htmlFor={htmlFor} className="mb-0">
            {label}
          </Label>
        ) : (
          <span>{label}</span>
        )}
        {info != null && <InfoTip label={label.replace(/:\s*$/, '')}>{info}</InfoTip>}
      </span>
      {children}
      {hint != null && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  )
}
