import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { BUFFER_SECONDS } from '../lib/audio/constants'
import type { BufferSize } from '../lib/audio/constants'
import { FIGURES } from '../lib/audio/session-log'
import type { Figure } from '../lib/audio/session-log'
import { cn } from '../lib/cn'
import { DESKTOP } from '../platform'
import { engineLink, player, usePlayer } from '../state'
import { loadDetails, saveDetails } from '../state/persistence'
import { OutputSwitches, SoundPath } from './native-output'
import { SectionLabel } from './section-label'
import { Button, Field, SimpleSelect } from './ui'

const FIGURE_NAMES = Object.keys(FIGURES) as Figure[]

const BUFFER_NAMES: Record<BufferSize, string> = {
  off: 'Off',
  tiny: 'Very short',
  short: 'Short',
  normal: 'Normal',
  long: 'Long',
}
const bufferOption = (size: BufferSize) => ({
  value: size,
  label: `${BUFFER_NAMES[size]} (${BUFFER_SECONDS[size] * 1000} ms${BUFFER_SECONDS[size] < BUFFER_SECONDS.short ? ', may click' : ''})`,
})

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border py-1.5 last:border-b-0">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium wrap-break-word tabular-nums">{children}</dd>
    </div>
  )
}

function Buffer() {
  const buffer = usePlayer((s) => s.buffer)
  return (
    <Field
      label="Buffer:"
      htmlFor="buffer"
      info={
        <>
          <p>
            How much sound waits before it plays. A longer buffer survives longer hiccups of the
            turntable, but the music starts later.
          </p>
          <p>Choose Long if there are underruns. It cannot help with output dropouts.</p>
          {!DESKTOP || player.bufferSizes.includes('off') ? (
            <p>
              Very short and Off are for trying out. With Off only the little that the browser itself
              keeps is left, and gaps before the output cannot be counted.
            </p>
          ) : (
            <p>Very short is for trying out.</p>
          )}
        </>
      }
    >
      <SimpleSelect
        id="buffer"
        value={buffer}
        onValueChange={(size) => void player.setBuffer(size as BufferSize)}
        options={player.bufferSizes.map(bufferOption)}
        disabled={!player.canSetBuffer}
      />
      {!player.canSetBuffer && <p className="mt-1 text-sm text-muted">This browser manages the buffer itself.</p>}
    </Field>
  )
}

const hertz = (rate: number | null | undefined) => (rate ? `${rate} Hz` : '–')

function Facts() {
  const { status, failure, systemOutput, info } = usePlayer(
    useShallow(({ status, failure, systemOutput, info }) => ({ status, failure, systemOutput, info })),
  )
  return (
    <dl>
      <Row label="Status">{failure ? `${status} (${failure})` : status}</Row>
      <Row label="System default is">{systemOutput ?? '–'}</Row>
      <Row label="Mode">{info?.mode ?? '–'}</Row>
      {/* The way of the sound shows them already. */}
      {!(DESKTOP && engineLink) && (
        <>
          <Row label="Turntable rate">{hertz(info?.inputRate)}</Row>
          <Row label="App rate">{hertz(info?.contextRate)}</Row>
          <Row label="Output rate">{hertz(info?.outputRate)}</Row>
        </>
      )}
      <Row label="Channels">{info?.channels ?? '–'}</Row>
      <Row label="Warnings">{info ? info.warnings.join(', ') || 'none' : '–'}</Row>
    </dl>
  )
}

/** Live figures, written straight to the page: they change 25 times a second. */
function Figures() {
  const cells = useRef<Partial<Record<Figure, HTMLSpanElement | null>>>({})
  useEffect(() => {
    const show = () => {
      if (document.hidden) return
      const texts = player.log.figures()
      for (const name of FIGURE_NAMES) {
        const cell = cells.current[name]
        if (cell && cell.textContent !== texts[name]) cell.textContent = texts[name]
      }
    }
    show()
    const stopReports = player.onReport(show)
    const stopStates = usePlayer.subscribe(show)
    document.addEventListener('visibilitychange', show)
    return () => {
      stopReports()
      stopStates()
      document.removeEventListener('visibilitychange', show)
    }
  }, [])
  return (
    <dl>
      {FIGURE_NAMES.map((name) => (
        <Row key={name} label={FIGURES[name]}>
          <span
            data-figure={name}
            ref={(element) => {
              cells.current[name] = element
            }}
          />
        </Row>
      ))}
    </dl>
  )
}

function Events() {
  const [events, setEvents] = useState(player.log.events)
  useEffect(() => {
    // The same array as long as nothing was added, so this renders only for new events.
    const update = () => setEvents(player.log.events)
    update()
    const stopReports = player.onReport(update)
    const stopStates = usePlayer.subscribe(update)
    return () => {
      stopReports()
      stopStates()
    }
  }, [])
  return (
    <section aria-label="Events">
      <SectionLabel
        info={
          <dl>
            <dt>Underruns</dt>
            <dd>The buffer ran empty and the sound paused.</dd>
            <dt>Overflows</dt>
            <dd>The buffer was full and a little sound was skipped.</dd>
            <dt>Lost 10 ms blocks</dt>
            <dd>Sound that never reached Needle.</dd>
            <dt>Output dropouts</dt>
            <dd>Gaps after Needle, for example on the way to a Bluetooth speaker.</dd>
            <dt>Buffer re-centred</dt>
            <dd>Turntable and output run on their own clocks. Needle evens that out where the music is quiet.</dd>
          </dl>
        }
      >
        Events:
      </SectionLabel>
      {events.length === 0 ? (
        <p className="mt-2 text-muted">None yet.</p>
      ) : (
        <ol className="mt-2 max-h-64 overflow-y-auto tabular-nums">
          {events.map((event, index) => (
            <li key={index}>{event}</li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** Everything there is to know about the sound. Closed until asked for, then remembered. */
export function Details({ className }: { className?: string }) {
  const [open, setOpen] = useState(loadDetails)
  const toggle = () => {
    setOpen(!open)
    saveDetails(!open)
  }
  return (
    <div className={className}>
      <div className="text-center">
        <Button aria-expanded={open} aria-controls="details" onClick={toggle}>
          {open ? 'Hide details' : 'Show details'}
          <ChevronDownIcon
            aria-hidden
            className={cn('transition-transform motion-reduce:transition-none', open && 'rotate-180')}
          />
        </Button>
      </div>
      <div id="details" hidden={!open} className="mt-6">
        {open && (
          <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-6">
              <Buffer />
              {DESKTOP && engineLink && (
                <>
                  <OutputSwitches />
                  <SoundPath />
                </>
              )}
              <Facts />
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              <Figures />
              <Events />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
