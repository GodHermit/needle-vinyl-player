import { cn } from '../../lib/cn'
import { focusRing, focusRingOnBlack } from './styles'

export type ButtonVariant = 'primary' | 'outline'
export type ButtonSize = 'sm' | 'md'

const base =
  'inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-md border font-medium transition-colors disabled:pointer-events-none disabled:opacity-[.65] [&_svg]:shrink-0'

const variants: Record<ButtonVariant, string> = {
  primary: `border-primary bg-primary text-primary-fg hover:border-primary-hover hover:bg-primary-hover active:border-primary-hover active:bg-primary-hover ${focusRingOnBlack}`,
  outline: 'border-border bg-bg text-fg hover:border-border-strong hover:bg-surface active:bg-surface-2',
}

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-[33px] px-2 py-1 text-sm leading-5',
  md: 'h-10 px-3 py-1.5 text-base leading-6',
}

/** Class string for a button look. */
export function buttonVariants({
  variant = 'outline',
  size = 'md',
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(base, focusRing, variants[variant], buttonSizes[size], className)
}

/** Class string for the tape-cell look (for custom elements). */
export function cellVariants({
  active = false,
  round = false,
  className,
}: { active?: boolean; round?: boolean; className?: string } = {}) {
  return cn(
    'relative inline-flex size-[58px] shrink-0 select-none items-center justify-center border border-border bg-bg text-2xl leading-none text-fg',
    round ? 'rounded-full' : 'rounded-md',
    active && 'z-10 border-fg-emphasis shadow-cell',
    className,
  )
}
