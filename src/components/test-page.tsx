import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BUFFER_SECONDS } from '../lib/audio/constants'
import type { BufferSize } from '../lib/audio/constants'
import type { AudioDevice } from '../lib/audio/devices'
import { isActive, isPlaying } from '../lib/audio/status'
import type { Report } from '../lib/audio/types'
import { player, usePlayer } from '../state'
import { Button, Field, SimpleSelect } from './ui'

/** Bare page for checking the audio engine with a real record. The full interface replaces it. */

const COUNTERS = {
  underruns: 'Underruns',
  overflows: 'Overflows',
  lost: 'Lost 10 ms blocks',
  outputDropouts: 'Output dropouts',
  recentres: 'Buffer re-centred',
} as const

type Counter = keyof typeof COUNTERS
type Counts = Record<Counter, number | null>

const countersOf = ({ buffer, lost, outputDropouts }: Report): Counts => ({
  underruns: buffer && buffer.underruns,
  overflows: buffer && buffer.overflows,
  lost,
  outputDropouts,
  recentres: buffer && buffer.recentres,
})

const count = (value: number | null) => (value === null ? 'not measured' : String(value))
const COUNTER_NAMES = Object.keys(COUNTERS) as Counter[]

const LIVE = {
  time: 'Playing for',
  level: 'Peak now, left / right',
  highest: 'Highest peak',
  quietest: 'Quietest 2 seconds',
  fill: 'Buffer now',
  range: 'Buffer lowest / highest',
  underruns: COUNTERS.underruns,
  overflows: COUNTERS.overflows,
  lost: COUNTERS.lost,
  outputDropouts: COUNTERS.outputDropouts,
  recentres: COUNTERS.recentres,
} as const

type LiveName = keyof typeof LIVE

const db = (peak: number) => (peak > 0 ? `${(20 * Math.log10(peak)).toFixed(1)} dB` : 'silent')

const clock = (ms: number) => {
  const seconds = Math.floor(ms / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

const options = (devices: AudioDevice[]) =>
  devices.map((d) => ({
    value: d.id,
    label: d.connected ? d.label : `${d.label} (not connected)`,
    disabled: !d.connected,
  }))

const BUFFER_NAMES: Record<BufferSize, string> = { short: 'Short', normal: 'Normal', long: 'Long' }

const bufferOptions = (Object.keys(BUFFER_NAMES) as BufferSize[]).map((size) => ({
  value: size,
  label: `${BUFFER_NAMES[size]} (${BUFFER_SECONDS[size] * 1000} ms)`,
}))

/** Running figures since Play was pressed, written to the page without React. */
class Figures {
  private readonly startedAt = performance.now()
  private highest = 0
  private quietest = Number.POSITIVE_INFINITY
  private windowPeak = 0
  private windowEnd = 0
  private lowestFill = Number.POSITIVE_INFINITY
  private highestFill = 0
  private underruns = 0

  update(report: Report): Record<LiveName, string> {
    const now = performance.now()
    const peak = Math.max(report.left, report.right)
    const { buffer } = report
    const counters = countersOf(report)
    if (!buffer?.buffering) {
      this.highest = Math.max(this.highest, peak)
      if (this.windowEnd === 0) this.windowEnd = now + 2000
      this.windowPeak = Math.max(this.windowPeak, peak)
      if (now >= this.windowEnd) {
        this.quietest = Math.min(this.quietest, this.windowPeak)
        this.windowPeak = 0
        this.windowEnd = now + 2000
      }
    }
    // While it refills only the dip that emptied it counts.
    if (buffer && (!buffer.buffering || buffer.underruns > this.underruns)) {
      this.lowestFill = Math.min(this.lowestFill, buffer.lowestMs)
      this.highestFill = Math.max(this.highestFill, buffer.highestMs)
      this.underruns = buffer.underruns
    }
    const ms = (value: number) => (Number.isFinite(value) ? `${Math.round(value)} ms` : '–')
    return {
      time: this.elapsed(),
      level: `${db(report.left)} / ${db(report.right)}`,
      highest: db(this.highest),
      quietest: Number.isFinite(this.quietest) ? db(this.quietest) : '–',
      fill: buffer ? ms(buffer.fillMs) : 'managed by the browser',
      range: buffer ? `${ms(this.lowestFill)} / ${ms(this.highestFill)}` : 'not measured',
      underruns: count(counters.underruns),
      overflows: count(counters.overflows),
      lost: count(counters.lost),
      outputDropouts: count(counters.outputDropouts),
      recentres: count(counters.recentres),
    }
  }

  elapsed(): string {
    return clock(performance.now() - this.startedAt)
  }
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border py-1.5 last:border-b-0">
      <dt className="text-muted">{label}</dt>
      <dd className="m-0 text-right font-medium tabular-nums">{children}</dd>
    </div>
  )
}

function LiveFigures({ playing }: { playing: boolean }) {
  const cells = useRef<Partial<Record<LiveName, HTMLSpanElement | null>>>({})
  const [log, setLog] = useState<string[]>([])

  useEffect(() => {
    if (!playing) return
    const figures = new Figures()
    let previous: Partial<Counts> = {}
    let first = true
    const note = (text: string) => {
      const line = `${figures.elapsed()} ${text}`
      setLog((lines) => [...lines, line])
    }
    const stopReports = player.onReport((report) => {
      if (first) setLog([])
      first = false
      const texts = figures.update(report)
      for (const name of Object.keys(texts) as LiveName[]) {
        const cell = cells.current[name]
        if (cell) cell.textContent = texts[name]
      }
      const counts = countersOf(report)
      const changed = COUNTER_NAMES.filter((name) => (counts[name] ?? 0) > (previous[name] ?? 0))
      previous = counts
      if (changed.length > 0) note(changed.map((name) => `${COUNTERS[name]}: ${counts[name]}`).join(', '))
    })
    const stopStatus = usePlayer.subscribe((now, before) => {
      const ordinary = isPlaying(now.status) && isPlaying(before.status) && now.status !== 'low-signal'
      if (now.status !== before.status && !ordinary) note(now.status)
    })
    return () => {
      stopReports()
      stopStatus()
    }
  }, [playing])

  return (
    <>
      <dl className="m-0" data-testid="live">
        {(Object.keys(LIVE) as LiveName[]).map((name) => (
          <Row key={name} label={LIVE[name]}>
            <span
              data-figure={name}
              ref={(element) => {
                cells.current[name] = element
              }}
            >
              –
            </span>
          </Row>
        ))}
      </dl>
      <div>
        <h2 className="mb-2 text-base font-normal">Events:</h2>
        {log.length === 0 ? (
          <p className="m-0 text-muted">None yet.</p>
        ) : (
          <ol className="m-0 list-none p-0 tabular-nums">
            {log.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ol>
        )}
      </div>
    </>
  )
}

export function TestPage() {
  const s = usePlayer()
  const active = isActive(s.status) || s.status === 'input-lost'
  const needsAccess = s.status === 'needs-permission' || s.status === 'permission-denied'

  useEffect(() => {
    void player.init()
  }, [])

  return (
    <div className="mt-6 grid gap-6 min-[992px]:grid-cols-2">
      <div className="flex flex-col gap-6">
        <Field label="Turntable:" htmlFor="input">
          <SimpleSelect
            id="input"
            placeholder="Choose an input"
            value={s.inputId ?? ''}
            onValueChange={(id) => void player.selectInput(id)}
            options={options(s.inputs)}
            disabled={s.inputs.length === 0}
          />
        </Field>
        <Field label="Output:" htmlFor="output">
          <SimpleSelect
            id="output"
            value={s.outputId}
            onValueChange={(id) => void player.selectOutput(id)}
            options={options(s.outputs)}
          />
        </Field>
        <Field
          label="Buffer:"
          htmlFor="buffer"
          hint={player.canSetBuffer ? undefined : 'This browser manages the buffer itself.'}
        >
          <SimpleSelect
            id="buffer"
            value={s.buffer}
            onValueChange={(size) => player.setBuffer(size as BufferSize)}
            options={bufferOptions}
            disabled={!player.canSetBuffer}
          />
        </Field>
        {needsAccess ? (
          <Button variant="primary" onClick={() => void player.requestAccess()}>
            Allow audio input
          </Button>
        ) : (
          <Button
            variant="primary"
            disabled={!active && s.inputId === null}
            onClick={() => void (active ? player.stop() : player.play())}
          >
            {active ? 'Stop' : 'Play'}
          </Button>
        )}
        <dl className="m-0">
          <Row label="Status">
            <span role="status">{s.failure ? `${s.status} (${s.failure})` : s.status}</span>
          </Row>
          <Row label="System default is">{s.systemOutput ?? '–'}</Row>
          <Row label="Mode">{s.info?.mode ?? '–'}</Row>
          <Row label="Turntable rate">{s.info?.inputRate ? `${s.info.inputRate} Hz` : '–'}</Row>
          <Row label="App rate">{s.info ? `${s.info.contextRate} Hz` : '–'}</Row>
          <Row label="Output rate">{s.info ? `${s.info.outputRate} Hz` : '–'}</Row>
          <Row label="Channels">{s.info?.channels ?? '–'}</Row>
          <Row label="Warnings">{s.info?.warnings.join(', ') || 'none'}</Row>
        </dl>
      </div>
      <div className="flex flex-col gap-6">
        <LiveFigures playing={active} />
      </div>
    </div>
  )
}
