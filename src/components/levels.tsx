import { useEffect, useId, useRef, useState } from 'react'
import { LevelMeter, METER_FLOOR, METER_LAMPS, METER_STEP } from '../lib/audio/level-meter'
import { isPlaying } from '../lib/audio/status'
import { cn } from '../lib/cn'
import { player, usePlayer } from '../state'
import { SectionLabel } from './section-label'

const CHANNELS = ['Left', 'Right'] as const
type Channel = (typeof CHANNELS)[number]

const LAMPS = Array.from({ length: METER_LAMPS }, (_, lamp) => lamp)
/** A number under every fourth lamp: -48, -36, -24, -12, 0. */
const SCALE = LAMPS.map((lamp) => (lamp % 4 === 0 ? METER_FLOOR + lamp * METER_STEP : null))

const grid =
  'grid grid-cols-[1rem_repeat(17,minmax(0,1fr))_3.5rem] items-center gap-x-0.5 sm:grid-cols-[1.5rem_repeat(17,minmax(0,1fr))_4.5rem] sm:gap-x-2'

const format = (db: number) => (db < METER_FLOOR ? '–' : `${Math.min(0, db).toFixed(0).replace('-0', '0').replace('-', '−')} dB`)

/** Screen readers get a new value at most this often. */
const SPOKEN_INTERVAL_MS = 1000

/** Shows levels by writing to the lamps directly; React is not involved while music plays. */
class Row {
  readonly meter = new LevelMeter()
  private readonly lamps: HTMLElement[]
  private readonly value: HTMLElement
  private readonly element: HTMLElement
  private readonly shown = new Float32Array(METER_LAMPS)
  private spokenAt = 0

  constructor(element: HTMLElement) {
    this.element = element
    this.lamps = [...element.querySelectorAll<HTMLElement>('.meter-lamp')]
    this.value = element.querySelector<HTMLElement>('[data-peak]')!
  }

  clear(): void {
    for (const lamp of this.lamps) lamp.style.removeProperty('--glow')
    this.value.textContent = format(this.meter.peak)
    this.element.setAttribute('aria-valuenow', String(METER_FLOOR))
    this.element.setAttribute('aria-valuetext', 'silent')
  }

  draw(now: number): void {
    this.lamps.forEach((lamp, i) => {
      const glow = Math.fround(Math.round(this.meter.glow(i) * 50) / 50)
      if (glow === this.shown[i]) return
      this.shown[i] = glow
      lamp.style.setProperty('--glow', String(glow))
    })
    const text = format(this.meter.peak)
    if (this.value.textContent !== text) this.value.textContent = text
    if (now - this.spokenAt < SPOKEN_INTERVAL_MS) return
    this.spokenAt = now
    const level = Math.max(METER_FLOOR, Math.min(0, Math.round(this.meter.peak)))
    this.element.setAttribute('aria-valuenow', String(level))
    this.element.setAttribute('aria-valuetext', level === METER_FLOOR ? 'silent' : `${level} dB`)
  }
}

function clippingText(channels: Channel[]): string {
  if (channels.length === 0) return ''
  const side = channels.length === 2 ? 'on both sides' : `on the ${channels[0].toLowerCase()}`
  return `Clipping ${side}: the signal is too loud for USB. Lower the turntable’s input level in Audio MIDI Setup, if it has one.`
}

/** Two rows of lamps that follow the music. */
export function Levels({ className }: { className?: string }) {
  const headingId = useId()
  const rows = useRef<Partial<Record<Channel, HTMLDivElement | null>>>({})
  const playing = usePlayer((s) => isPlaying(s.status))
  const [clipping, setClipping] = useState('')
  /** Stays true until Stop, so that a loud record is announced once and not at every peak. */
  const [clipped, setClipped] = useState(false)

  useEffect(() => {
    const { Left, Right } = rows.current
    if (!playing || !Left || !Right) return
    const left = new Row(Left)
    const right = new Row(Right)
    let last = performance.now()
    const stopReports = player.onReport((report) => {
      const now = performance.now()
      const seconds = (now - last) / 1000
      last = now
      left.meter.update(report.left, seconds)
      right.meter.update(report.right, seconds)
      const clipping = CHANNELS.filter((c) => (c === 'Left' ? left : right).meter.clipping)
      setClipping(clippingText(clipping))
      if (clipping.length > 0) setClipped(true)
      if (document.hidden) return
      left.draw(now)
      right.draw(now)
    })
    return () => {
      stopReports()
      setClipping('')
      setClipped(false)
      for (const element of [Left, Right]) new Row(element).clear()
    }
  }, [playing])

  return (
    <section aria-labelledby={headingId} className={cn('min-w-0', className)}>
      <SectionLabel
        id={headingId}
        info={
          <>
            <p>How loud the turntable is, from −48 to 0 dB. One lamp stays on at the latest peak.</p>
            <p>Loud passages around −12 to −3 dB are ideal. At 0 dB the sound is cut off.</p>
          </>
        }
      >
        Levels:
      </SectionLabel>
      <div className="mx-auto mt-3 flex max-w-3xl flex-col gap-2 sm:gap-3">
        {CHANNELS.map((channel) => (
          <div
            key={channel}
            ref={(element) => {
              rows.current[channel] = element
            }}
            role="meter"
            aria-label={`${channel} level`}
            aria-valuemin={METER_FLOOR}
            aria-valuemax={0}
            aria-valuenow={METER_FLOOR}
            aria-valuetext="silent"
            className={grid}
          >
            <span aria-hidden className="text-sm text-muted">
              {channel[0]}
            </span>
            {LAMPS.map((lamp) => (
              <span key={lamp} aria-hidden className="meter-lamp">
                <span className="lamp-layer lamp-halo" />
                <span className="lamp-layer lamp-bulb" />
              </span>
            ))}
            <span aria-hidden data-peak="" className="text-right text-sm whitespace-nowrap text-muted tabular-nums">
              –
            </span>
          </div>
        ))}
        <div aria-hidden className={cn(grid, 'text-center text-xs leading-4 text-muted tabular-nums')}>
          <span />
          {SCALE.map((db, lamp) => (
            <span key={lamp} className="flex justify-center whitespace-nowrap">
              {db === null ? null : String(db).replace('-', '−')}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-2 min-h-5 text-center text-sm font-medium">{clipping}</p>
      <p role="status" className="sr-only">
        {clipped && 'The signal is too loud and clips.'}
      </p>
    </section>
  )
}
