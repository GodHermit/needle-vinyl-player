import { afterEach, expect, it, vi } from 'vitest'
import { EqualizerView } from './equalizer-view'

/** [top, bottom] of everything drawn last in the colour of the bars. */
let bars: [number, number][] = []

class FakePath {
  boxes: [number, number][] = []
  roundRect(_x: number, y: number, _width: number, height: number) {
    this.boxes.push([y, y + height])
  }
}

function setup() {
  vi.stubGlobal('Path2D', FakePath)
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => name }))
  const canvas = document.createElement('canvas')
  const context = {
    fillStyle: '',
    setTransform() {},
    clearRect() {},
    fill(path: FakePath) {
      if (this.fillStyle === '--fg') bars = path.boxes
    },
  }
  canvas.getContext = (() => context) as unknown as typeof canvas.getContext
  const view = new EqualizerView(canvas)
  view.resize(140, 200)
  return view
}

const side = (db: number) => new Float32Array(2048).fill(db)
const play = (view: EqualizerView, from: number) => {
  for (let i = 0; i < 30; i++) view.update({ left: side(-20), right: side(-40), hertz: 11.7 }, from + i * 16)
}

afterEach(() => vi.unstubAllGlobals())

it('draws the left channel up and the right channel down', () => {
  play(setup(), 1000)
  expect(bars).toHaveLength(10)
  for (const [top, bottom] of bars) expect(100 - top).toBeGreaterThan(bottom - 100)
})

it('keeps the bars when only the height changes', () => {
  const view = setup()
  play(view, 1000)
  view.resize(140, 160)
  expect(bars).toHaveLength(10)
})
