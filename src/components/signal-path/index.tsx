import { useEffect, useId, useRef } from 'react'
import { BUFFER_SECONDS } from '../../lib/audio/constants'
import type { BufferSize } from '../../lib/audio/constants'
import type { Report } from '../../lib/audio/types'
import { cn } from '../../lib/cn'
import { player, usePlayer } from '../../state'
import { SectionLabel } from '../section-label'
import { InfoTip, ToggleGroup, ToggleGroupItem } from '../ui'
import { BUFFER_NAMES } from './buffer-names'
import { Diagram } from './diagram'

const BUFFER_SIZES = Object.keys(BUFFER_NAMES) as BufferSize[]

function BufferChoice() {
  const buffer = usePlayer((s) => s.buffer)
  const labelId = useId()
  return (
    <div className="flex items-center gap-2">
      <span id={labelId} className="text-sm text-muted">
        Buffer
      </span>
      <ToggleGroup
        type="single"
        aria-labelledby={labelId}
        value={buffer}
        // Radix sends '' when the active item is pressed again; one is always on.
        onValueChange={(size) => size && player.setBuffer(size as BufferSize)}
      >
        {BUFFER_SIZES.map((size) => (
          <ToggleGroupItem key={size} size="sm" value={size}>
            {BUFFER_NAMES[size]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <InfoTip label="Buffer" align="end">
        <p>How much sound waits before it plays. More of it survives longer hiccups of the turntable.</p>
        <dl>
          {BUFFER_SIZES.map((size) => (
            <div key={size} className="contents">
              <dt>{BUFFER_NAMES[size]}</dt>
              <dd>Sound starts {BUFFER_SECONDS[size]} s after Play.</dd>
            </div>
          ))}
        </dl>
        <p>Choose Long if there are underruns. It cannot help when the output itself cuts out.</p>
      </InfoTip>
    </div>
  )
}

const FAULTS = ['underruns', 'overflows', 'lost', 'outputDropouts'] as const
type Fault = (typeof FAULTS)[number]

const FAULT_NAMES: Record<Fault, string> = {
  underruns: 'Underruns',
  overflows: 'Overflows',
  lost: 'Lost frames',
  outputDropouts: 'Output dropouts',
}

const countOf = (report: Report, fault: Fault): number | null =>
  fault === 'lost' || fault === 'outputDropouts' ? report[fault] : report.buffer && report.buffer[fault]

/** Until the first report. Whether the browser counts the gaps of the output only shows then. */
function idleCount(fault: Fault): string {
  if (fault === 'outputDropouts') return '–'
  return player.canSetBuffer ? '0' : 'not measured'
}

/** Counters since Play was pressed; they stay readable after Stop. */
function Faults({ className }: { className?: string }) {
  const values = useRef<Partial<Record<Fault, HTMLSpanElement | null>>>({})
  useEffect(() => {
    const show = (textOf: (fault: Fault) => string) => {
      for (const fault of FAULTS) {
        const element = values.current[fault]
        const text = textOf(fault)
        if (element && element.textContent !== text) element.textContent = text
      }
    }
    const stopReports = player.onReport((report) => show((fault) => String(countOf(report, fault) ?? 'not measured')))
    // A new Play starts from zero; coming back after a loose cable does not.
    const stopStates = usePlayer.subscribe((state, previous) => {
      if (state.status === 'starting' && !['starting', 'input-lost'].includes(previous.status)) show(idleCount)
    })
    return () => {
      stopReports()
      stopStates()
    }
  }, [])
  return (
    <ul className={cn('flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted tabular-nums', className)}>
      {FAULTS.map((fault) => (
        <li key={fault}>
          {FAULT_NAMES[fault]}:{' '}
          <span
            data-fault={fault}
            ref={(element) => {
              values.current[fault] = element
            }}
          >
            {idleCount(fault)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** The way of the sound from the turntable to the output, and what went wrong on it. */
export function SignalPath({ className }: { className?: string }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className={cn('min-w-0', className)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <SectionLabel
          id={headingId}
          info={
            <>
              <p>
                Turntable and output each run on their own clock. The buffer between them evens out
                the difference.
              </p>
              <dl>
                <dt>Underruns</dt>
                <dd>The buffer ran empty and the sound paused.</dd>
                <dt>Overflows</dt>
                <dd>The buffer was full and a little sound was skipped.</dd>
                <dt>Lost frames</dt>
                <dd>10 ms pieces that never reached Needle.</dd>
                <dt>Output dropouts</dt>
                <dd>Gaps after Needle, for example on the way to a Bluetooth speaker.</dd>
              </dl>
              <p>
                If the sample rates differ, the sound is converted once on its way out. Set both to
                the same rate in Audio MIDI Setup to avoid that.
              </p>
            </>
          }
        >
          Signal path:
        </SectionLabel>
        {player.canSetBuffer && <BufferChoice />}
      </div>
      <Diagram />
      <Faults className="mt-2" />
    </section>
  )
}
