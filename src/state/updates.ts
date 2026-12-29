import { Workbox } from 'workbox-window'
import { create } from 'zustand'
import { canStop } from '../lib/audio/status'
import { player } from './store'

const CHECK_EVERY_MS = 60 * 60 * 1000
/** Longer than fading out, or than going from one turntable to another. */
const SETTLE_MS = 1000

/** Whether a newer Needle has been downloaded and waits to be used. */
export const useUpdate = create<{ ready: boolean }>()(() => ({ ready: false }))

let workbox: Workbox | null = null

/**
 * Switches every open window to the version that waits. One that plays goes on with the old version
 * until it is stopped; only if it has to start its audio again before that may it miss a file.
 */
export const update = () => workbox?.messageSkipWaiting()

/** Stores the app for use without internet, and looks for newer versions. */
export function connectUpdates(reload = () => location.reload()): void {
  if (!('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  const offer = () => useUpdate.setState({ ready: true })
  workbox = new Workbox(`${import.meta.env.BASE_URL}sw.js`)
  workbox.addEventListener('waiting', offer)

  let updated = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const reloadWhenStopped = () => {
    clearTimeout(timer)
    const { status } = player.state
    // The user should also be able to read what went wrong.
    if (!updated || canStop(status) || status === 'output-lost' || status === 'error') return
    timer = setTimeout(reload, SETTLE_MS)
  }
  let stored = serviceWorker.controller !== null
  serviceWorker.addEventListener('controllerchange', () => {
    // On the first visit it only means that the app is now stored.
    updated ||= stored
    stored = true
    useUpdate.setState({ ready: false })
    reloadWhenStopped()
  })
  player.onState(reloadWhenStopped)

  const check = (registration: ServiceWorkerRegistration) => {
    // Workbox stops watching if a download fails.
    if (registration.waiting) offer()
    registration.update().catch(() => {})
  }
  workbox
    .register()
    // An installed app can stay open for days.
    .then((registration) => {
      if (!registration) return
      // Loaded past the stored app, with Shift held down.
      if (registration.active) stored = true
      setInterval(() => check(registration), CHECK_EVERY_MS)
    })
    // Where storage is not allowed, the app works as it is.
    .catch(() => {})
}
