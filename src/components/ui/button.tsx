import type { ComponentProps } from 'react'
import { buttonVariants } from './variants'
import type { ButtonSize, ButtonVariant } from './variants'

export interface ButtonProps extends ComponentProps<'button'> {
  /** primary = black (Bootstrap btn-dark), outline = white with grey border (default). */
  variant?: ButtonVariant
  size?: ButtonSize
}

export function Button({ className, variant, size, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={buttonVariants({ variant, size, className })} {...props} />
}
