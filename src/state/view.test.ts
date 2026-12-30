import { beforeEach, describe, expect, it, vi } from 'vitest'

const root = document.documentElement

/** A fresh page on a system that is dark or light. */
async function open(systemIsDark: boolean) {
  const system = Object.assign(new EventTarget(), { matches: systemIsDark })
  vi.stubGlobal('matchMedia', () => system)
  vi.resetModules()
  const view = await import('./view')
  view.connectView()
  return {
    ...view,
    turnSystem(dark: boolean) {
      system.matches = dark
      system.dispatchEvent(new Event('change'))
    },
  }
}

beforeEach(() => {
  localStorage.clear()
  root.removeAttribute('data-theme')
  root.style.removeProperty('--bg')
  document.head.innerHTML = '<meta name="theme-color" content="#ffffff">'
})

describe('view', () => {
  it('follows the system until a theme is chosen', async () => {
    const { setView, turnSystem, useView } = await open(true)
    expect(root.dataset.theme).toBe('dark')
    turnSystem(false)
    expect(root.dataset.theme).toBe('light')
    setView({ theme: 'dark' })
    expect(root.dataset.theme).toBe('dark')
    turnSystem(true)
    turnSystem(false)
    expect(useView.getState()).toEqual({ theme: 'dark', instructions: true, dark: true })
  })

  it('is kept for the next visit', async () => {
    const { setView } = await open(true)
    setView({ theme: 'light' })
    setView({ instructions: false })
    const { useView } = await open(true)
    expect(useView.getState()).toEqual({ theme: 'light', instructions: false, dark: false })
    expect(root.dataset.theme).toBe('light')
  })

  it('gives the title bar the colour of the page', async () => {
    const titleBar = document.querySelector('meta[name="theme-color"]')
    root.style.setProperty('--bg', '#141517')
    const { setView } = await open(true)
    expect(titleBar).toHaveAttribute('content', '#141517')
    root.style.setProperty('--bg', '#ffffff')
    setView({ theme: 'light' })
    expect(titleBar).toHaveAttribute('content', '#ffffff')
  })

  it('follows other windows', async () => {
    const { useView } = await open(false)
    localStorage.setItem('needle-view', '{"theme":"dark","instructions":false}')
    window.dispatchEvent(new StorageEvent('storage', { key: 'needle-view' }))
    expect(root.dataset.theme).toBe('dark')
    expect(useView.getState().instructions).toBe(false)
    // Everything was cleared there.
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(useView.getState()).toEqual({ theme: 'system', instructions: true, dark: false })
  })

  it.each(['', 'null', '{oops', '[]', '3', '{"theme":"toString","instructions":0}'])(
    'falls back to the defaults for %j',
    async (saved) => {
      localStorage.setItem('needle-view', saved)
      const { loadView } = await open(false)
      expect(loadView()).toEqual({ theme: 'system', instructions: true })
    },
  )
})
