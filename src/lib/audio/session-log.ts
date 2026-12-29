import { canStop, isActive } from './status'
import type { Status } from './status'
import type { Report } from './types'

const QUIET_WINDOW_SECONDS = 2
/** A longer gap between reports is a pause of the page, about which nothing is known. */
const MAX_GAP_SECONDS = 0.5
/** Older events make room: a very bad connection could add several a second. */
const MAX_EVENTS = 200

const COUNTERS = {
  underruns: 'Underruns',
  overflows: 'Overflows',
  lost: 'Lost 10 ms blocks',
  outputDropouts: 'Output dropouts',
  recentres: 'Buffer re-centred',
} as const

type Counter = keyof typeof COUNTERS

export const FIGURES = {
  time: 'Playing for',
  level: 'Peak now, left / right',
  highest: 'Highest peak',
  quietest: 'Quietest 2 seconds',
  fill: 'Buffer now',
  range: 'Buffer lowest / highest',
  ...COUNTERS,
} as const

export type Figure = keyof typeof FIGURES

const EVENT_NAMES: Partial<Record<Status, string>> = {
  ready: 'Stopped',
  'no-turntable': 'Stopped',
  playing: 'Playing',
  'low-signal': 'Very quiet signal',
  'input-lost': 'Turntable disconnected',
  'output-lost': 'Output lost',
  'permission-denied': 'Audio input blocked',
  error: 'Error',
}

const countOf = ({ buffer, lost, outputDropouts }: Report, counter: Counter): number | null => {
  if (counter === 'lost') return lost
  if (counter === 'outputDropouts') return outputDropouts
  return buffer && buffer[counter]
}

const count = (value: number | null) => (value === null ? 'not measured' : String(value))

const db = (peak: number) => (peak > 0 ? `${(20 * Math.log10(peak)).toFixed(1)} dB` : 'silent')

const ms = (value: number) => (Number.isFinite(value) ? `${Math.round(value)} ms` : '–')

const clock = (seconds: number) =>
  [seconds / 60, seconds % 60].map((part) => String(Math.floor(part)).padStart(2, '0')).join(':')

/** Everything measured since Play was pressed. Stays readable after Stop. */
export class SessionLog {
  /** A new array whenever something is added. */
  events: readonly string[] = []
  private report: Report | null = null
  /** Since Play, for the events. */
  private seconds = 0
  /** Only the time with sound: not while the buffer fills or the turntable is away. */
  private played = 0
  /** When the report before this one came; null after an interruption. */
  private reportedAt: number | null = 0
  private live = false
  private disconnected = false
  private highest = 0
  private quietest = Number.POSITIVE_INFINITY
  private windowPeak = 0
  private windowSeconds = 0
  private lowestFill = Number.POSITIVE_INFINITY
  private highestFill = 0

  /** Takes a report with running totals, `seconds` after Play. */
  add(report: Report, seconds: number): void {
    const { buffer } = report
    const before = this.report
    const passed = seconds - (this.reportedAt ?? seconds)
    this.report = report
    this.seconds = seconds
    this.reportedAt = seconds
    this.live = true

    if (!buffer?.buffering) {
      this.played += passed
      const peak = Math.max(report.left, report.right)
      this.highest = Math.max(this.highest, peak)
      this.windowPeak = Math.max(this.windowPeak, peak)
      this.windowSeconds += Math.min(passed, MAX_GAP_SECONDS)
      if (this.windowSeconds >= QUIET_WINDOW_SECONDS) {
        this.quietest = Math.min(this.quietest, this.windowPeak)
        this.windowPeak = 0
        this.windowSeconds = 0
      }
    }
    // While it refills only the dip that emptied it counts.
    if (buffer && (!buffer.buffering || buffer.underruns > (before?.buffer?.underruns ?? 0))) {
      this.lowestFill = Math.min(this.lowestFill, buffer.lowestMs)
      this.highestFill = Math.max(this.highestFill, buffer.highestMs)
    }
    const grown = (Object.keys(COUNTERS) as Counter[]).filter(
      (counter) => (countOf(report, counter) ?? 0) > ((before && countOf(before, counter)) ?? 0),
    )
    if (grown.length > 0) {
      this.note(grown.map((counter) => `${COUNTERS[counter]}: ${countOf(report, counter)}`).join(', '))
    }
  }

  /** Notes a status change, `seconds` after Play. The quiet between tracks is nothing special. */
  change(status: Status, before: Status, seconds: number): void {
    if (!canStop(before)) return
    if (!isActive(status)) {
      this.live = false
      this.reportedAt = null
    }
    if (status === 'playing' && before === 'quiet') return
    const name = EVENT_NAMES[status]
    if (!name) return
    // It is tried again and again until it opens; it still was unplugged only once.
    if (status === 'input-lost' && this.disconnected) return
    this.disconnected = status === 'input-lost'
    this.seconds = seconds
    this.note(name)
  }

  figures(): Record<Figure, string> {
    const { report } = this
    const empty = '–'
    if (!report) {
      return Object.fromEntries(Object.keys(FIGURES).map((name) => [name, empty])) as Record<Figure, string>
    }
    const { buffer } = report
    return {
      time: clock(this.played),
      level: this.live ? `${db(report.left)} / ${db(report.right)}` : empty,
      highest: db(this.highest),
      quietest: Number.isFinite(this.quietest) ? db(this.quietest) : empty,
      fill: buffer ? (this.live ? ms(buffer.fillMs) : empty) : 'managed by the browser',
      range: buffer ? `${ms(this.lowestFill)} / ${ms(this.highestFill)}` : 'not measured',
      underruns: count(countOf(report, 'underruns')),
      overflows: count(countOf(report, 'overflows')),
      lost: count(countOf(report, 'lost')),
      outputDropouts: count(countOf(report, 'outputDropouts')),
      recentres: count(countOf(report, 'recentres')),
    }
  }

  private note(text: string): void {
    this.events = [...this.events, `${clock(this.seconds)} ${text}`].slice(-MAX_EVENTS)
  }
}
