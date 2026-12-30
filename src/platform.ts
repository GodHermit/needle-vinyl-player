/** True in the Mac app (`vite build --mode desktop`), false on the web. A constant, so each build keeps only its own half. */
export const DESKTOP = import.meta.env.MODE === 'desktop'
