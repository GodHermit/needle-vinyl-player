import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Status } from '../lib/audio/status'

type Listener = () => void

/** Stands in for the browser's side of service workers. */
const world = vi.hoisted(() => ({
  waiting: null as Listener | null,
  skipWaiting: vi.fn(),
  registration: {
    active: null as object | null,
    waiting: null as object | null,
    update: () => Promise.reject(new Error('no internet')),
  },
}))

vi.mock('workbox-window', () => ({
  Workbox: class {
    addEventListener = (_: 'waiting', listener: Listener) => (world.waiting = listener)
    register = () => Promise.resolve(world.registration)
    messageSkipWaiting = world.skipWaiting
  },
}))

async function open({ controlled }: { controlled: boolean }) {
  vi.resetModules()
  const container = Object.assign(new EventTarget(), { controller: controlled ? {} : null })
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container })
  const { player, usePlayer } = await import('./store')
  const { connectUpdates } = await import('./updates')
  const { UpdateNotice } = await import('../components/update-notice')
  const listeners: ((state: typeof player.state) => void)[] = []
  vi.spyOn(player, 'onState').mockImplementation((listener) => {
    listeners.push(listener)
    return () => {}
  })
  const state = { ...player.state }
  vi.spyOn(player, 'state', 'get').mockImplementation(() => state)
  const reload = vi.fn()
  connectUpdates(reload)
  render(<UpdateNotice />)
  return {
    reload,
    become: (status: Status) =>
      act(() => {
        state.status = status
        usePlayer.setState({ status })
        for (const listener of listeners) listener(state)
      }),
    controllerChange: () => act(() => void container.dispatchEvent(new Event('controllerchange'))),
  }
}

const offer = () => screen.queryByRole('button', { name: 'Update' })

describe('updates', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'setTimeout', 'clearTimeout'] }))

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    Object.assign(world.registration, { active: null, waiting: null })
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('offers a new version while stopped, and switches when asked', async () => {
    const { become, controllerChange, reload } = await open({ controlled: true })
    become('playing')
    act(() => world.waiting!())
    expect(offer()).toBeNull()
    become('input-lost')
    expect(offer()).toBeNull()

    become('ready')
    expect(screen.getByText('Update ready')).toBeInTheDocument()
    expect(world.skipWaiting).not.toHaveBeenCalled()
    fireEvent.click(offer()!)
    expect(world.skipWaiting).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(5000)
    expect(reload).not.toHaveBeenCalled()

    controllerChange()
    expect(offer()).toBeNull()
    vi.advanceTimersByTime(5000)
    expect(reload).toHaveBeenCalledOnce()
  })

  it('reloads only after the music has really ended', async () => {
    const { become, controllerChange, reload } = await open({ controlled: true })
    become('playing')
    controllerChange()
    // Another turntable: it stops for a moment and starts again.
    become('ready')
    vi.advanceTimersByTime(500)
    become('starting')
    become('playing')
    vi.advanceTimersByTime(5000)
    expect(reload).not.toHaveBeenCalled()
    // The message must stay readable.
    become('output-lost')
    vi.advanceTimersByTime(5000)
    expect(reload).not.toHaveBeenCalled()

    become('ready')
    vi.advanceTimersByTime(5000)
    expect(reload).toHaveBeenCalledOnce()
  })

  it('does not reload when the first visit has been stored', async () => {
    const { controllerChange, reload } = await open({ controlled: false })
    controllerChange()
    vi.advanceTimersByTime(5000)
    expect(reload).not.toHaveBeenCalled()
    controllerChange()
    vi.advanceTimersByTime(5000)
    expect(reload).toHaveBeenCalledOnce()
  })

  it('updates a page that was loaded past the stored app', async () => {
    world.registration.active = {}
    const { controllerChange, reload } = await open({ controlled: false })
    controllerChange()
    vi.advanceTimersByTime(5000)
    expect(reload).toHaveBeenCalledOnce()
  })

  it('notices a version that Workbox missed', async () => {
    await open({ controlled: true })
    world.registration.waiting = {}
    expect(offer()).toBeNull()
    act(() => void vi.advanceTimersByTime(60 * 60 * 1000))
    expect(offer()).toBeInTheDocument()
  })
})
