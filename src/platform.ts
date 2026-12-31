/** True in the Mac app (`vite build --mode desktop`), false on the web. A constant, so each build keeps only its own half. */
export const DESKTOP = import.meta.env.MODE === 'desktop'

/**
 * Whether the Mac app could run here; on other systems the web version does not mention it.
 * An iPad calls itself a Mac too, but only phones and tablets have `window.orientation`.
 * Touch says nothing here: a MacBook can have a touch screen.
 */
export const onMac = () => navigator.platform.startsWith('Mac') && !('orientation' in window)
