import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useRatchetDrum } from './use-ratchet-drum'

const drum = (first: number, base: number) =>
  renderHook(({ digit }) => useRatchetDrum(digit, base), { initialProps: { digit: first } })

describe('useRatchetDrum', () => {
  it.each([
    { from: 8, to: 9, base: 10, target: 9 },
    { from: 9, to: 0, base: 10, target: 10 },
    { from: 5, to: 0, base: 6, target: 6 },
    { from: 2, to: 0, base: 10, target: 0 },
    { from: 0, to: 9, base: 10, target: -1 },
  ])('rolls the short way from $from to $to of $base', async ({ from, to, base, target }) => {
    const { result, rerender } = drum(from, base)
    rerender({ digit: to })
    expect(result.current.target).toBe(target)
    await waitFor(() => expect(result.current.rotation.get()).toBeCloseTo(target, 2), { timeout: 3000 })
  })

  it('stays put when a digit changes and changes back at once', async () => {
    const { result, rerender } = drum(0, 10)
    rerender({ digit: 1 })
    rerender({ digit: 0 })
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(result.current.rotation.get()).toBeCloseTo(0, 2)
  })
})
