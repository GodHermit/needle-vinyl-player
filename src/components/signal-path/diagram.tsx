import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { displayName } from '../../lib/audio/devices'
import { isPlaying } from '../../lib/audio/status'
import { BUFFER_SECONDS } from '../../lib/audio/constants'
import { cn } from '../../lib/cn'
import { player, usePlayer } from '../../state'
import { BUFFER_NAMES } from './buffer-names'
import { Wires } from './wires'
import type { Contacts } from './geometry'

const NARROW: Contacts = [37, 63]
const WIDE: Contacts = [20, 80]

const kHz = (rate: number) => `${rate / 1000} kHz`

/**
 * Caption, name and detail above a grey body, like the columns of the Enigma wiring diagram.
 * On phones the text moves into the body, so that nothing stands between the wires.
 */
function Block({
  caption,
  name,
  detail,
  children,
}: {
  caption: string
  name: string
  detail: string
  children: ReactNode
}) {
  return (
    <div className="min-w-0 border-border text-center max-md:relative max-md:rounded-[14px] max-md:border max-md:bg-surface max-md:px-3 max-md:py-4">
      <div className="text-[0.6875rem] leading-4 tracking-[0.08em] text-muted uppercase">{caption}</div>
      <div className="truncate leading-6 font-bold" title={name}>
        {name}
      </div>
      <div className="truncate text-xs leading-4 text-muted">{detail}</div>
      <div className="border-border bg-surface max-md:mt-1 md:relative md:mt-2 md:flex md:h-32 md:items-center md:justify-center md:rounded-[14px] md:border">
        {children}
      </div>
    </div>
  )
}

/** Contacts on the edges of a block where wires arrive or leave. */
function Dots({ at, contacts, tone, live }: { at: 'start' | 'end'; contacts: Contacts; tone: 'in' | 'out'; live: boolean }) {
  return contacts.map((contact) => (
    <span
      key={contact}
      aria-hidden
      className={cn(
        'absolute z-[1] size-3 -translate-1/2 rounded-full border bg-bg',
        'top-(--y) left-(--x) md:top-(--contact) md:left-(--edge)',
      )}
      style={{
        '--contact': `${contact}%`,
        '--edge': at === 'start' ? '-1px' : 'calc(100% + 1px)',
        '--x': `${contact}%`,
        '--y': at === 'start' ? '-1px' : 'calc(100% + 1px)',
        borderColor: live ? `var(--signal-${tone})` : 'var(--border-strong)',
        backgroundColor: live ? `var(--signal-${tone})` : undefined,
      } as React.CSSProperties}
    />
  ))
}

/** Waves inside the buffer: they arrive orange and leave blue. */
function BufferCoil({ live }: { live: boolean }) {
  const half = (y: number, start: number) =>
    `M${start} ${y}q4.17 -12 8.33 0t8.33 0t8.33 0t8.33 0t8.33 0t8.35 0`
  return (
    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full max-md:hidden">
      {WIDE.map((y) => (
        <g key={y} fill="none" strokeWidth={live ? 2.75 : 1.5} className="[&_path]:[vector-effect:non-scaling-stroke]">
          <path d={half(y, 0)} stroke={live ? 'var(--signal-in)' : 'var(--border-strong)'} />
          <path d={half(y, 50)} stroke={live ? 'var(--signal-out)' : 'var(--border-strong)'} />
        </g>
      ))}
    </svg>
  )
}

const idleFill = () => (player.canSetBuffer ? 'empty' : 'automatic')

/** Fill of the buffer, written straight to the page. */
function BufferFill({ live }: { live: boolean }) {
  const text = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const element = text.current
    if (!live || !element) return
    let average: number | null = null
    let shownAt = 0
    const stop = player.onReport(({ buffer }) => {
      if (!buffer) return
      // The fill swings with every burst the output reads; the average is what matters.
      average = average === null || buffer.buffering ? buffer.fillMs : average + (buffer.fillMs - average) * 0.05
      const now = performance.now()
      if (now - shownAt < 250) return
      shownAt = now
      element.textContent = `${Math.round(average / 10) * 10} ms`
    })
    return () => {
      stop()
      element.textContent = idleFill()
    }
  }, [live])
  return (
    <span ref={text} data-buffer-fill="" className="text-2xl font-light tabular-nums">
      {idleFill()}
    </span>
  )
}

function Rate({ rate }: { rate: number | null | undefined }) {
  return <span className="text-2xl font-light">{rate ? kHz(rate) : '–'}</span>
}

/** Turntable → Buffer → Output, with the real devices and sample rates. */
export function Diagram({ className }: { className?: string }) {
  const { info, input, output, buffer, live } = usePlayer(
    useShallow((s) => ({
      info: s.info,
      input: s.inputs.find((d) => d.id === s.inputId)?.label ?? 'Not connected',
      output:
        (s.outputId === 'default' && s.systemOutput) ||
        (s.outputs.find((d) => d.id === s.outputId)?.label ?? 'System default'),
      buffer: s.buffer,
      live: isPlaying(s.status),
    })),
  )

  let conversion = 'stopped'
  if (info) {
    if (info.inputRate === null) conversion = 'input rate not known'
    else conversion = info.outputRate === info.inputRate ? 'same rate' : `converted from ${kHz(info.inputRate)}`
  }

  const wires = (tone: 'in' | 'out', from: Contacts, to: Contacts) => (
    <>
      {/* 64px: the text above the blocks. */}
      <Wires tone={tone} from={from} to={to} live={live} className="mt-16 h-32 max-md:hidden" />
      <Wires tone={tone} from={from} to={to} live={live} vertical className="h-14 md:hidden" />
    </>
  )

  return (
    <div
      role="group"
      aria-label="Path of the sound"
      className={cn(
        'grid rounded-md border border-border bg-bg p-4 md:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,5fr)_minmax(0,3fr)_minmax(0,5fr)] md:px-8 md:py-6',
        className,
      )}
    >
      <Block
        caption="Turntable"
        name={displayName(input)}
        detail={info ? (info.channels === 1 ? 'mono' : 'stereo') : 'stopped'}
      >
        <Dots at="end" contacts={NARROW} tone="in" live={live} />
        <Rate rate={info?.inputRate} />
      </Block>
      {wires('in', NARROW, WIDE)}
      <Block
        caption="Buffer"
        name={player.canSetBuffer ? BUFFER_NAMES[buffer] : 'Browser'}
        detail={player.canSetBuffer ? `aims for ${BUFFER_SECONDS[buffer] * 1000} ms` : 'managed by the browser'}
      >
        <BufferCoil live={live} />
        <Dots at="start" contacts={WIDE} tone="in" live={live} />
        <Dots at="end" contacts={WIDE} tone="out" live={live} />
        <BufferFill live={live} />
      </Block>
      {wires('out', WIDE, NARROW)}
      <Block caption="Output" name={displayName(output)} detail={conversion}>
        <Dots at="start" contacts={NARROW} tone="out" live={live} />
        <Rate rate={info?.outputRate} />
      </Block>
    </div>
  )
}
