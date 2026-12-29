/**
 * Shared class strings for the UI kit (Bootstrap 5 look of the reference site).
 */

/**
 * Keyboard focus indicator for buttons, cells, triggers: no outline or glow —
 * the element's own border turns black (like the reference's active tape cell).
 */
export const focusRing = 'outline-none focus-visible:border-fg-emphasis'

/** On black controls a black border shows nothing, so a white line inside it marks the focus. */
export const focusRingOnBlack = 'focus-visible:shadow-[inset_0_0_0_2px_var(--bg)]'

/** Bootstrap `.dropdown-menu` look shared by Select and Popover content. */
export const menuContent =
  'z-50 min-w-[10rem] overflow-hidden rounded-md border border-border bg-bg p-2 text-base text-fg shadow-menu outline-none'

/**
 * Joins direct children like a Bootstrap `.input-group`: borders collapse
 * (-2px, the border width), only the outer corners are rounded, hovered/focused child on top.
 */
export const joinedChildren =
  '[&>*]:relative [&>*]:rounded-none [&>*:first-child]:rounded-l-md [&>*:last-child]:rounded-r-md [&>*:not(:first-child)]:-ml-0.5 [&>*:hover]:z-[5] [&>*:focus-visible]:z-20 [&>*:focus-within]:z-20'
