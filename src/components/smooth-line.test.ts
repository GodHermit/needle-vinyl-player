import { expect, it } from 'vitest'
import { smoothLine } from './smooth-line'

/** All points of the path: [control, control, end] of each curve. */
const curves = (path: string) =>
  path.split('C').slice(1).map((curve) => curve.split(' ').map((pair) => pair.split(',').map(Number)))

it('goes through every point', () => {
  const points = [{ x: 0, y: 5 }, { x: 10, y: 5 }, { x: 30, y: 20 }, { x: 60, y: 0 }]
  const path = smoothLine(points)
  expect(path).toMatch(/^M0\.00,5\.00C/)
  expect(curves(path).map((curve) => curve[2])).toEqual([[10, 5], [30, 20], [60, 0]])
})

it('has no corners, and never swings past the points', () => {
  const points = [{ x: 0, y: 0 }, { x: 10, y: 1 }, { x: 20, y: 30 }, { x: 30, y: 31 }, { x: 40, y: 2 }]
  const parts = curves(smoothLine(points))
  parts.slice(1).forEach(([leaving], i) => {
    const [, arriving, [x, y]] = parts[i]
    expect((y - arriving[1]) / (x - arriving[0])).toBeCloseTo((leaving[1] - y) / (leaving[0] - x), 1)
  })
  parts.forEach(([a, b], i) => {
    const [low, high] = [points[i].y, points[i + 1].y].sort((p, q) => p - q)
    for (const [, y] of [a, b]) {
      expect(y).toBeGreaterThanOrEqual(low - 0.01)
      expect(y).toBeLessThanOrEqual(high + 0.01)
    }
  })
})
