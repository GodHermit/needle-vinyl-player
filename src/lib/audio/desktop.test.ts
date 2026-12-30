import { describe, expect, it, vi } from 'vitest'
import { macAccess } from './desktop'

describe('access in the Mac app', () => {
  it('tells when the user has changed it in System Settings', async () => {
    const microphone = vi.fn<() => Promise<PermissionState>>().mockResolvedValue('denied')
    const access = macAccess({ microphone, askForMicrophone: vi.fn() })
    const changed = vi.fn()
    access.onAccessChange(changed)
    await access.queryAccess()

    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() => expect(microphone).toHaveBeenCalledTimes(2))
    expect(changed).not.toHaveBeenCalled()

    microphone.mockResolvedValue('granted')
    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce())
  })

  it('fails like a refused browser permission', async () => {
    const access = macAccess({ microphone: vi.fn(), askForMicrophone: async () => false })
    await expect(access.requestAccess()).rejects.toMatchObject({ kind: 'permission' })
  })
})
