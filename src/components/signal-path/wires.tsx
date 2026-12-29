import { cn } from '../../lib/cn'
import { wirePath } from './geometry'
import type { Contacts } from './geometry'

const SIDES = ['L', 'R'] as const

export interface WiresProps {
  tone: 'in' | 'out'
  from: Contacts
  to: Contacts
  /** Grey and still when nothing plays. */
  live: boolean
  vertical?: boolean
  className?: string
}

/** The two channels between two blocks. */
export function Wires({ tone, from, to, live, vertical = false, className }: WiresProps) {
  const color = live ? `var(--signal-${tone})` : 'var(--border-strong)'
  return (
    <div aria-hidden className={cn('relative', className)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        {SIDES.map((side, i) => {
          const d = wirePath(from[i], to[i], vertical)
          return (
            <g key={side} fill="none" stroke={color} className="[&_path]:[vector-effect:non-scaling-stroke]">
              {live && <path d={d} strokeOpacity={0.18} strokeWidth={8} />}
              <path d={d} strokeWidth={live ? 2.75 : 1.5} />
              {live && <path d={d} stroke="var(--bg)" strokeWidth={1.5} strokeLinecap="round" className="wire-flow" />}
            </g>
          )
        })}
      </svg>
      {SIDES.map((side, i) => {
        const middle = `${(from[i] + to[i]) / 2}%`
        return (
          <span
            key={side}
            className="absolute flex h-[17px] w-5 -translate-1/2 items-center justify-center rounded-sm border border-bg text-[11px] leading-none font-bold text-bg"
            style={{ backgroundColor: color, ...(vertical ? { left: middle, top: '50%' } : { left: '50%', top: middle }) }}
          >
            {side}
          </span>
        )
      })}
    </div>
  )
}
