export interface Point {
  x: number
  y: number
}

/**
 * SVG path of a smooth line through all points, from left to right. Between two points it never
 * goes above or below them (monotone cubic interpolation), so it promises nothing that was not set.
 */
export function smoothLine(points: Point[]): string {
  const slopes = points.slice(1).map((to, i) => (to.y - points[i].y) / (to.x - points[i].x))
  // Level at the ends and at every peak and dip, in between the harmonic mean of both sides.
  const tangents = points.map((_, i) => {
    const [before, after] = [slopes[i - 1] ?? 0, slopes[i] ?? 0]
    return before * after > 0 ? (2 * before * after) / (before + after) : 0
  })
  const show = (x: number, y: number) => `${x.toFixed(2)},${y.toFixed(2)}`
  const curves = points.slice(1).map((to, i) => {
    const from = points[i]
    const third = (to.x - from.x) / 3
    return `C${show(from.x + third, from.y + tangents[i] * third)} ${show(to.x - third, to.y - tangents[i + 1] * third)} ${show(to.x, to.y)}`
  })
  return `M${show(points[0].x, points[0].y)}${curves.join('')}`
}
