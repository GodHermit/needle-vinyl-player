import type { Report } from './types'

type Counts = [underruns: number, overflows: number, recentres: number, lost: number, dropouts: number]

const countsOf = ({ buffer, lost, outputDropouts }: Report): Counts => [
  buffer?.underruns ?? 0,
  buffer?.overflows ?? 0,
  buffer?.recentres ?? 0,
  lost ?? 0,
  outputDropouts ?? 0,
]

/**
 * Keeps counters going when their source starts again from zero: a new audio thread after a
 * sample-rate change, or a new session after the turntable came back.
 */
export class ReportTotals {
  private readonly finished: Counts = [0, 0, 0, 0, 0]
  private latest: Counts = [0, 0, 0, 0, 0]

  add(report: Report): Report {
    const counts = countsOf(report)
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] < this.latest[i]) this.finished[i] += this.latest[i]
    }
    this.latest = counts
    const [underruns, overflows, recentres, lost, dropouts] = counts.map((n, i) => n + this.finished[i])
    return {
      ...report,
      buffer: report.buffer && { ...report.buffer, underruns, overflows, recentres },
      lost: report.lost === null ? null : lost,
      outputDropouts: report.outputDropouts === null ? null : dropouts,
    }
  }
}
