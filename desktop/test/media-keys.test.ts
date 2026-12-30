import { createRequire } from 'node:module'
import { expect, it, vi } from 'vitest'
import { addon } from './addon'

const { press } = createRequire(import.meta.url)('../node_modules/.tmp/press.node') as {
  press: (key: 'play' | 'pause' | 'stop' | 'toggle') => void
}

it('passes on every media key that macOS sends, each time', async () => {
  const pressed = vi.fn()
  addon.onMediaKey(pressed)
  // Later, as in the app: nothing of the call above may be needed any more.
  await new Promise((resolve) => setTimeout(resolve, 50))
  for (const key of ['play', 'pause', 'stop', 'toggle', 'pause'] as const) press(key)
  await vi.waitFor(() => expect(pressed).toHaveBeenCalledTimes(5))
  expect(pressed.mock.calls.flat()).toEqual(['play', 'stop', 'stop', 'toggle', 'stop'])
})
