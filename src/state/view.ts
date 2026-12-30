import { create } from 'zustand'

export const THEMES = ['system', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

/** How the page looks. Nothing in here changes the sound. */
export interface ViewSettings {
  theme: Theme
  /** What the app does and how to start, below the title. */
  instructions: boolean
}

const KEY = 'needle-view'

const systemDark = matchMedia('(prefers-color-scheme: dark)')

/** Anything missing or damaged falls back to the defaults. */
export function loadView(): ViewSettings {
  let saved: Partial<Record<keyof ViewSettings, unknown>> | null = null
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    // Damaged, or a private window that refuses storage.
  }
  return {
    theme: THEMES.find((theme) => theme === saved?.theme) ?? 'system',
    instructions: saved?.instructions !== false,
  }
}

/** `dark` is what the theme comes down to right now. */
const resolve = (view: ViewSettings) => ({
  ...view,
  dark: view.theme === 'dark' || (view.theme === 'system' && systemDark.matches),
})

export const useView = create<ViewSettings & { dark: boolean }>()(() => resolve(loadView()))

function show(view: ViewSettings): void {
  const next = resolve(view)
  const root = document.documentElement
  root.dataset.theme = next.dark ? 'dark' : 'light'
  // The title bar of the installed app has the colour of the page.
  const background = getComputedStyle(root).getPropertyValue('--bg').trim()
  if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background)
  // Last, because the equalizer reads its colours from the page when this changes.
  useView.setState(next)
}

export function setView(change: Partial<ViewSettings>): void {
  const { theme, instructions } = useView.getState()
  const view = { theme, instructions, ...change }
  show(view)
  try {
    localStorage.setItem(KEY, JSON.stringify(view))
  } catch {
    // Private windows may refuse storage; the choice then lasts until the page is closed.
  }
}

/** Gives the page its theme, and follows the system and other windows. */
export function connectView(): void {
  show(useView.getState())
  systemDark.addEventListener('change', () => show(useView.getState()))
  window.addEventListener('storage', ({ key }) => {
    // null: everything was cleared.
    if (key === KEY || key === null) show(loadView())
  })
}
