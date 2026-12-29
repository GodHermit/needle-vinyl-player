import { beforeEach, describe, expect, it } from 'vitest'
import { findLook, loadLooks, setLook, useLooks, withNames } from './looks'

const device = (id: string, label: string) => ({ id, label, connected: true })
const MONITOR = device('hdmi', 'VG27AQ1A (HDMI)')
const PODS = device('pods', 'AirPods (Bluetooth)')
const DEVICES = [MONITOR, PODS]
const DESK = { name: 'Desk', icon: 'tv' }

beforeEach(() => {
  localStorage.clear()
  useLooks.setState([], true)
})

describe('looks', () => {
  it('are kept for the next visit', () => {
    setLook(MONITOR, DEVICES, DESK)
    expect(loadLooks()).toMatchObject([{ id: 'hdmi', label: 'VG27AQ1A (HDMI)', ...DESK }])
    expect(withNames(DEVICES, loadLooks()).map((d) => d.label)).toEqual(['Desk', 'AirPods (Bluetooth)'])
  })

  it('are forgotten when name and icon are the device’s own again', () => {
    setLook(MONITOR, DEVICES, DESK)
    setLook(MONITOR, DEVICES, { name: '  ', icon: null })
    expect(loadLooks()).toEqual([])
  })

  it('follow a device whose id has changed, without a second copy', () => {
    setLook(MONITOR, DEVICES, DESK)
    const moved = device('hdmi-2', MONITOR.label)
    expect(findLook(moved, [moved, PODS], useLooks.getState())).toMatchObject(DESK)
    setLook(moved, [moved, PODS], { ...DESK, name: 'Shelf' })
    expect(loadLooks()).toMatchObject([{ id: 'hdmi-2', label: MONITOR.label, name: 'Shelf', icon: 'tv' }])
  })

  it('never mix up two devices with the same name, even when one is away', () => {
    const twin = device('hdmi-2', MONITOR.label)
    const both = [MONITOR, twin]
    setLook(MONITOR, both, DESK)
    expect(findLook(twin, both, useLooks.getState())).toBeUndefined()
    expect(findLook(twin, [twin], useLooks.getState())).toBeUndefined()
    setLook(twin, [twin], { name: 'Shelf', icon: null })
    expect(withNames(both, loadLooks()).map((d) => d.label)).toEqual(['Desk', 'Shelf'])
    const moved = [device('a', MONITOR.label), device('b', MONITOR.label)]
    expect(withNames(moved, loadLooks())).toEqual(moved)
  })

  it('follow changes made in another window', () => {
    localStorage.setItem('needle-devices', JSON.stringify([{ ...PODS, ...DESK }]))
    window.dispatchEvent(new StorageEvent('storage', { key: 'needle-devices' }))
    expect(useLooks.getState()).toHaveLength(1)
  })

  it.each(['', '{oops', '{}', '[1,null,{"id":"x"}]'])('are empty for %j', (saved) => {
    localStorage.setItem('needle-devices', saved)
    expect(loadLooks()).toEqual([])
  })
})
