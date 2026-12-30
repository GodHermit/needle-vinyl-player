import type { ComponentProps } from 'react'
import { Select as SelectPrimitive } from 'radix-ui'
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from 'lucide-react'
import { cn } from '../../lib/cn'
import { focusRing, menuContent } from './styles'

/** `.form-select`: bordered 40px control with a chevron on the right. */
function SelectTrigger({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        'flex h-10 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-bg py-1.5 pr-2.5 pl-3 text-left text-base leading-6 font-medium text-fg transition-[border-color,box-shadow] hover:border-border-strong data-placeholder:font-normal data-placeholder:text-muted data-[state=open]:border-border-strong disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-[.65] [&>span]:min-w-0 [&>span]:truncate',
        focusRing,
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon aria-hidden className="size-4 shrink-0 text-fg opacity-80" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

/**
 * Dropdown list in a Portal (z-50), popper positioned 4px below the trigger,
 * at least as wide as the trigger, scrolls when taller than 24rem / viewport.
 */
function SelectContent({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position="popper"
        sideOffset={4}
        className={cn(
          menuContent,
          'relative max-h-[min(24rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] max-w-[var(--radix-select-content-available-width)] p-0',
          className,
        )}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="flex h-6 cursor-default items-center justify-center bg-bg text-muted">
          <ChevronUpIcon aria-hidden />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-2">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex h-6 cursor-default items-center justify-center bg-bg text-muted">
          <ChevronDownIcon aria-hidden />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

/** Rounded 4px item; hover = grey, selected = filled like a primary button. */
function SelectItem({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'relative flex w-full cursor-pointer select-none flex-col items-start rounded-sm [[role=option]+&]:mt-1 py-1.5 pr-8 pl-3 leading-6 outline-none',
        '[&[data-highlighted]:not([data-state=checked])]:bg-surface-2',
        'data-[state=checked]:bg-primary data-[state=checked]:text-primary-fg',
        'data-disabled:pointer-events-none data-disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="absolute top-2 right-2 flex size-4 items-center justify-center">
        <CheckIcon aria-hidden className="size-4" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  )
}

export interface SimpleSelectOption {
  /** Non-empty string (Radix Select does not allow ''). */
  value: string
  label: string
  disabled?: boolean
}

export interface SimpleSelectProps
  extends Omit<ComponentProps<typeof SelectPrimitive.Trigger>, 'children' | 'value'> {
  options: SimpleSelectOption[]
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
}

/**
 * One-liner select:
 * `<SimpleSelect aria-label="Output" value={v} onValueChange={setV} options={[{ value: 'default', label: 'System default' }]} />`.
 * `className`, `id`, `aria-*` and other rest props go to the trigger button.
 */
export function SimpleSelect({
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  ...triggerProps
}: SimpleSelectProps) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger {...triggerProps}>
        <SelectPrimitive.Value placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectPrimitive.Root>
  )
}
