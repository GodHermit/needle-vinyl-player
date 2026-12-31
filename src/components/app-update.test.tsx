import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DesktopBridge, FoundUpdate } from '../lib/desktop-bridge'
import { usePlayer } from '../state'
import { connectAppUpdates, loadAutomatic, useAppUpdate } from '../state/app-updates'
import { AppUpdateNotice, AppUpdateSettings } from './app-update'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const findUpdate = vi.fn<DesktopBridge['findUpdate']>()
const downloadUpdate = vi.fn<DesktopBridge['downloadUpdate']>()
const installUpdate = vi.fn()
const byHand = (version: string): FoundUpdate => ({ version, byItself: false })
const notice = () => screen.queryByText('Needle 27.1.1 is available')
const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] })
  window.needle = { findUpdate, downloadUpdate, installUpdate } as Partial<DesktopBridge> as DesktopBridge
  findUpdate.mockReset().mockResolvedValue(null)
  localStorage.clear()
  useAppUpdate.setState({ automatic: true, version: null, stage: 'by-hand', later: null, installing: false })
  usePlayer.setState({ status: 'ready' })
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete window.needle
})

it('looks for a new version at the start and once a day', async () => {
  render(<AppUpdateNotice />)
  findUpdate.mockRejectedValueOnce(new Error('no internet'))
  await act(async () => connectAppUpdates())
  expect(findUpdate).toHaveBeenCalledTimes(1)
  expect(notice()).toBeNull()
  // Nobody answered, so it does not wait for a whole day.
  await act(async () => void (await vi.advanceTimersByTimeAsync(HOUR_MS)))
  expect(findUpdate).toHaveBeenCalledTimes(2)
  await act(async () => void (await vi.advanceTimersByTimeAsync(DAY_MS - HOUR_MS)))
  expect(findUpdate).toHaveBeenCalledTimes(2)

  findUpdate.mockResolvedValue(byHand('27.1.1'))
  await act(async () => void (await vi.advanceTimersByTimeAsync(DAY_MS)))
  expect(notice()).toBeInTheDocument()
  act(() => usePlayer.setState({ status: 'playing' }))
  expect(notice()).toBeNull()
  act(() => usePlayer.setState({ status: 'ready' }))
  expect(notice()).toBeInTheDocument()
})

it('tells about a version once, if it has to wait', async () => {
  render(<AppUpdateNotice />)
  findUpdate.mockResolvedValue(byHand('27.1.1'))
  await act(async () => connectAppUpdates())
  await userEvent.click(button('Later'))
  await act(async () => void (await vi.advanceTimersByTimeAsync(DAY_MS)))
  expect(notice()).toBeNull()
  findUpdate.mockResolvedValue(byHand('27.1.2'))
  await act(async () => void (await vi.advanceTimersByTimeAsync(DAY_MS)))
  expect(screen.getByText('Needle 27.1.2 is available')).toBeInTheDocument()
})

it('asks nobody when it is switched off, until it is asked to', async () => {
  render(<AppUpdateSettings />)
  const automatic = screen.getByRole('switch', { name: 'Update automatically' })
  expect(automatic).toBeChecked()
  await userEvent.click(automatic)
  expect(loadAutomatic()).toBe(false)
  await act(async () => connectAppUpdates())
  await act(async () => void (await vi.advanceTimersByTimeAsync(3 * DAY_MS)))
  expect(findUpdate).not.toHaveBeenCalled()

  await userEvent.click(button('Check now'))
  expect(await screen.findByText('There is no new version to download.')).toBeInTheDocument()
  findUpdate.mockRejectedValueOnce(new Error('no internet'))
  await userEvent.click(button('Check now'))
  expect(await screen.findByText('The check did not work. Try again later.')).toBeInTheDocument()
  expect(findUpdate).toHaveBeenCalledTimes(2)

  await userEvent.click(automatic)
  expect(loadAutomatic()).toBe(true)
  expect(findUpdate).toHaveBeenCalledTimes(3)
})

it('downloads the new version and explains how to install it', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  render(<><AppUpdateNotice /><AppUpdateSettings /></>)
  findUpdate.mockResolvedValue(byHand('27.1.1'))
  await userEvent.click(button('Check now'))
  await userEvent.click(screen.getAllByRole('button', { name: 'Download' })[0])
  expect(click).toHaveBeenCalledOnce()
  expect(screen.getByRole('dialog', { name: 'Install Needle 27.1.1' })).toBeInTheDocument()
  await userEvent.click(button('Close'))
  expect(notice()).toBeNull()
})

it('keeps quiet when it is switched off during a check', async () => {
  render(<><AppUpdateNotice /><AppUpdateSettings /></>)
  let answer = (_found: FoundUpdate | null) => {}
  findUpdate.mockReturnValue(new Promise((resolve) => (answer = resolve)))
  act(() => connectAppUpdates())
  await userEvent.click(screen.getByRole('switch'))
  await act(async () => answer(byHand('27.1.1')))
  expect(notice()).toBeNull()
})

it('can look again after it has found a version', async () => {
  render(<AppUpdateSettings />)
  findUpdate.mockResolvedValue(byHand('27.1.1'))
  await userEvent.click(button('Check now'))
  expect(screen.getByText('Needle 27.1.1 is available.')).toBeInTheDocument()
  findUpdate.mockResolvedValue(byHand('27.1.2'))
  await userEvent.click(button('Check now'))
  expect(screen.getByText('Needle 27.1.2 is available.')).toBeInTheDocument()
})

it('downloads a version with the same certificate, and restarts when asked', async () => {
  let finish = (_ready: boolean) => {}
  downloadUpdate.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  findUpdate.mockResolvedValue({ version: '27.1.1', byItself: true })
  render(<><AppUpdateNotice /><AppUpdateSettings /></>)
  await userEvent.click(button('Check now'))
  expect(screen.getByText('Downloading Needle 27.1.1…')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Later' })).toBeNull()

  act(() => usePlayer.setState({ status: 'playing' }))
  await act(async () => finish(true))
  expect(screen.queryByRole('button', { name: 'Restart' })).toBeNull()
  act(() => usePlayer.setState({ status: 'ready' }))
  expect(screen.getByText('Needle 27.1.1 is ready')).toBeInTheDocument()
  expect(installUpdate).not.toHaveBeenCalled()
  await userEvent.click(screen.getAllByRole('button', { name: 'Restart' })[0])
  expect(installUpdate).toHaveBeenCalledOnce()
})

it('asks to download it by hand if macOS refuses it', async () => {
  downloadUpdate.mockResolvedValue(false)
  findUpdate.mockResolvedValue({ version: '27.1.1', byItself: true })
  render(<AppUpdateNotice />)
  await act(async () => connectAppUpdates())
  expect(notice()).toBeInTheDocument()
  expect(button('Download')).toBeInTheDocument()
})

it('tries again after a download that was cut off', async () => {
  downloadUpdate.mockRejectedValueOnce(new Error('no internet')).mockResolvedValue(true)
  findUpdate.mockResolvedValue({ version: '27.1.1', byItself: true })
  render(<AppUpdateNotice />)
  await act(async () => connectAppUpdates())
  expect(screen.queryByRole('button')).toBeNull()
  await act(async () => void (await vi.advanceTimersByTimeAsync(HOUR_MS)))
  expect(screen.getByText('Needle 27.1.1 is ready')).toBeInTheDocument()
})

it('keeps a version that is ready while a newer release is being built', async () => {
  downloadUpdate.mockResolvedValue(true)
  findUpdate.mockResolvedValue({ version: '27.1.1', byItself: true })
  render(<AppUpdateNotice />)
  await act(async () => connectAppUpdates())
  findUpdate.mockResolvedValue(null)
  await act(async () => void (await vi.advanceTimersByTimeAsync(DAY_MS)))
  expect(findUpdate).toHaveBeenCalledTimes(2)
  expect(button('Restart')).toBeInTheDocument()
})

it('looks at a version again that could not be installed', async () => {
  downloadUpdate.mockResolvedValueOnce(false).mockResolvedValue(true)
  findUpdate.mockResolvedValue({ version: '27.1.1', byItself: true })
  render(<><AppUpdateNotice /><AppUpdateSettings /></>)
  await userEvent.click(button('Check now'))
  expect(notice()).toBeInTheDocument()
  await userEvent.click(button('Check now'))
  expect(screen.getByText('Needle 27.1.1 is ready')).toBeInTheDocument()
})
