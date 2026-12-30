/**
 * Shared class strings for the UI kit (Bootstrap 5 look of the reference site).
 */

/**
 * Keyboard focus indicator for buttons, fields and triggers: no outline or glow —
 * the element's own border turns black (white in the dark theme).
 */
export const focusRing = 'outline-none focus-visible:border-fg-emphasis'

/** On filled controls that border shows nothing, so a line in the page colour inside it marks the focus. */
export const focusRingOnBlack = 'focus-visible:shadow-[inset_0_0_0_2px_var(--bg)]'

/** Bootstrap `.dropdown-menu` look shared by Select and Popover content. */
export const menuContent =
  'z-50 min-w-[10rem] overflow-hidden rounded-md border border-border bg-bg p-2 text-base text-fg shadow-menu outline-none'
