import type { Spectrum } from '../../lib/audio/spectrum'
import { Bar, Reference, bandEdges, loudness } from './bands'

/** CSS pixels. */
const BAR_WIDTH = 8
const BAR_STEP = 14
const MARK_HEIGHT = 3
/** Between a bar and its mark. */
const MARK_GAP = 4
/** Below this a bar is only a dot. */
const VISIBLE = 0.02
/** After a pause of the page the bars go on from where they were. */
const MAX_STEP_SECONDS = 0.5

/** Draws the equalizer on a canvas, without React: bass to treble, left channel up, right channel down. */
export class EqualizerView {
  private readonly canvas: HTMLCanvasElement
  private width = 0
  private height = 0
  private edges: number[] = []
  private bars: { up: Bar; down: Bar }[] = []
  private reference = new Reference()
  private drawnAt = 0
  private pixelRatio = 1

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
  }

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
    this.pixelRatio = devicePixelRatio
    this.canvas.width = Math.round(width * devicePixelRatio)
    this.canvas.height = Math.round(height * devicePixelRatio)
    const count = Math.max(1, Math.floor((width + BAR_STEP - BAR_WIDTH) / BAR_STEP))
    if (count !== this.bars.length) {
      this.edges = bandEdges(count)
      this.bars = Array.from({ length: count }, (_, i) => this.bars[i] ?? { up: new Bar(), down: new Bar() })
    }
    // Setting the size has emptied the canvas.
    this.draw()
  }

  clear(): void {
    this.bars = this.bars.map(() => ({ up: new Bar(), down: new Bar() }))
    this.reference = new Reference()
    this.draw()
  }

  /** Moves the bars towards the sound of this moment; without a spectrum they sink. */
  update(spectrum: Spectrum | null, now: number): void {
    // Zoomed, or moved to another display.
    if (this.pixelRatio !== devicePixelRatio) this.resize(this.width, this.height)
    const seconds = Math.min(MAX_STEP_SECONDS, Math.max(0, (now - this.drawnAt) / 1000))
    this.drawnAt = now
    const levels = this.bars.map((_, i) => {
      if (!spectrum) return [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]
      const { left, right, hertz } = spectrum
      return [left, right].map((side) => loudness(side, hertz, this.edges[i], this.edges[i + 1]))
    })
    this.reference.follow(Math.max(...levels.flat()), seconds)
    this.bars.forEach(({ up, down }, i) => {
      up.move(this.reference.height(levels[i][0]), seconds)
      down.move(this.reference.height(levels[i][1]), seconds)
    })
    this.draw()
  }

  /** Takes its colours from the page each time. */
  draw(): void {
    const context = this.canvas.getContext('2d')
    if (!context || this.width === 0) return
    const middle = this.height / 2
    const dot = BAR_WIDTH / 2
    const most = middle - dot - MARK_GAP - MARK_HEIGHT
    const dots = new Path2D()
    const bars = new Path2D()
    const marks = new Path2D()
    let x = (this.width - (this.bars.length * BAR_STEP - (BAR_STEP - BAR_WIDTH))) / 2
    for (const { up, down } of this.bars) {
      const above = dot + up.level * most
      const below = dot + down.level * most
      const path = Math.max(up.level, down.level) < VISIBLE ? dots : bars
      path.roundRect(x, middle - above, BAR_WIDTH, above + below, dot)
      if (up.peak > VISIBLE) {
        marks.roundRect(x, middle - dot - up.peak * most - MARK_GAP - MARK_HEIGHT, BAR_WIDTH, MARK_HEIGHT, 1.5)
      }
      if (down.peak > VISIBLE) {
        marks.roundRect(x, middle + dot + down.peak * most + MARK_GAP, BAR_WIDTH, MARK_HEIGHT, 1.5)
      }
      x += BAR_STEP
    }
    const colors = getComputedStyle(this.canvas)
    const scale = this.canvas.width / this.width
    context.setTransform(scale, 0, 0, scale, 0, 0)
    context.clearRect(0, 0, this.width, this.height)
    for (const [path, color] of [
      [dots, '--border'],
      [bars, '--fg'],
      [marks, '--accent'],
    ] as const) {
      context.fillStyle = colors.getPropertyValue(color)
      context.fill(path)
    }
  }
}
