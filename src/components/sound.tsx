import { useId } from 'react'
import { SlidersVerticalIcon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { BANDS, FLAT, TONE_PRESETS, TONE_RANGE_DB, presetOf } from '../lib/audio/tone'
import type { Tone, TonePreset } from '../lib/audio/tone'
import { cn } from '../lib/cn'
import { player, usePlayer } from '../state'
import { placeOf } from './equalizer/bands'
import { smoothLine } from './smooth-line'
import { Button, Fader, Field, SimpleSelect } from './ui'

const PRESET_NAMES: Record<TonePreset, string> = {
  flat: 'Flat',
  warm: 'Warm',
  bass: 'More bass',
  voice: 'Clear voices',
  bright: 'Bright',
  crackle: 'Less crackle',
  low: 'Quiet listening',
  author: 'Special from Author',
}

const PRESET_OPTIONS = Object.entries(PRESET_NAMES).map(([value, label]) => ({ value, label }))
const CUSTOM = 'custom'

const hertz = (band: number) => (band < 1000 ? `${band} Hz` : `${band / 1000} kHz`)
const decibels = (gain: number) => `${gain > 0 ? '+' : gain < 0 ? '−' : ''}${Math.abs(gain)} dB`

export interface SoundProps {
  /** Whether the line is shown over the live bars. */
  adjusting: boolean
  onAdjustingChange: (adjusting: boolean) => void
  className?: string
}

/** Presets to choose or to start from. */
export function Sound({ adjusting, onAdjustingChange, className }: SoundProps) {
  const { tone, customTone } = usePlayer(useShallow(({ tone, customTone }) => ({ tone, customTone })))
  return (
    <Field
      className={className}
      label="Sound:"
      htmlFor="sound"
      info={
        <>
          <p>Flat leaves the music exactly as it is on the record.</p>
          <p>
            “Adjust”, the button with the sliders, shows the sound as a line over the live bars. Drag
            its points up or down. Where you raise something, everything gets quieter, so that loud
            music does not distort. Turn up your speakers or headphones instead.
          </p>
          <p>“Custom” is the last sound you made yourself.</p>
          <p>“Quiet listening” lifts what the ear misses at a low volume.</p>
          <p>“Special from Author” is warm, with voices and guitars in front.</p>
        </>
      }
    >
      <div className="flex gap-2">
        <SimpleSelect
          id="sound"
          value={presetOf(tone) ?? CUSTOM}
          onValueChange={(name) =>
            player.setTone(name === CUSTOM ? (customTone ?? FLAT) : TONE_PRESETS[name as TonePreset])
          }
          options={[...PRESET_OPTIONS, { value: CUSTOM, label: 'Custom', disabled: !customTone }]}
        />
        {adjusting && <Button onClick={() => player.setTone(FLAT)}>Reset</Button>}
        <Button
          variant={adjusting ? 'primary' : 'outline'}
          aria-pressed={adjusting}
          title="Adjust the sound"
          onClick={() => onAdjustingChange(!adjusting)}
        >
          <SlidersVerticalIcon aria-hidden />
          <span className="max-[991px]:sr-only">Adjust</span>
        </Button>
      </div>
    </Field>
  )
}

/** The way of the handles: above and below it is room for their values, and for the names below. */
const FIELD = 'absolute inset-x-0 inset-y-13'

/** The tone as one smooth line, on a box of 100 × 100 with "as recorded" in the middle. */
function ToneLine({ tone }: { tone: Tone }) {
  const id = useId()
  const height = (gain: number) => 50 - (gain / TONE_RANGE_DB) * 50
  const line = smoothLine([
    // Beyond the outer bands the sound returns to what it was.
    { x: 0, y: height(tone[0] * 0.6) },
    ...BANDS.map((band, i) => ({ x: placeOf(band) * 100, y: height(tone[i]) })),
    { x: 100, y: height(tone[BANDS.length - 1] * 0.6) },
  ])
  // A new preset flows into place; under the pointer the line must not lag behind the handle.
  const flow = 'transition-[d] duration-300 group-has-active:transition-none motion-reduce:transition-none'
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      // An SVG does not stretch between two edges by itself.
      className={cn(FIELD, 'h-[calc(100%-6.5rem)] w-full overflow-visible')}
    >
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="100">
        <stop offset="0" stopColor="var(--accent)" stopOpacity="0.5" />
        <stop offset="0.5" stopColor="var(--accent)" stopOpacity="0.08" />
        <stop offset="1" stopColor="var(--accent)" stopOpacity="0.5" />
      </linearGradient>
      {BANDS.map((band) => (
        <path
          key={band}
          d={`M${placeOf(band) * 100},0V100`}
          vectorEffect="non-scaling-stroke"
          className="stroke-surface-2 stroke-1"
        />
      ))}
      <path d="M0,50H100" vectorEffect="non-scaling-stroke" className="stroke-border stroke-1" />
      <path d={`${line}L100,50L0,50Z`} fill={`url(#${id})`} className={flow} />
      <path
        d={line}
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
        className={cn('fill-none stroke-accent stroke-3', flow)}
      />
    </svg>
  )
}

/** The tone as a line over the live bars, with a handle at each band it changes. */
export function SoundCurve({ className }: { className?: string }) {
  const tone = usePlayer((s) => s.tone)
  return (
    <div role="group" aria-label="Adjust the sound" className={cn('group relative', className)}>
      <ToneLine tone={tone} />
      {BANDS.map((band, i) => (
        <div
          key={band}
          className="absolute inset-y-0 w-1/10 -translate-x-1/2"
          style={{ left: `${placeOf(band) * 100}%` }}
        >
          <Fader
            label={hertz(band)}
            text={decibels(tone[i])}
            value={tone[i]}
            range={TONE_RANGE_DB}
            onValueChange={(gain) => player.setTone(tone.with(i, gain))}
            className={cn(
              FIELD,
              // Handles and values flow along with the line.
              '[&>span]:transition-[bottom,top,opacity] [&>span]:duration-300 group-has-active:[&>span]:transition-none motion-reduce:[&>span]:transition-none',
            )}
          />
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 flex justify-center text-xs leading-5 whitespace-nowrap text-muted sm:text-sm sm:leading-5"
          >
            {/* The unit once is enough. */}
            {i === 0 ? hertz(band) : band < 1000 ? band : `${band / 1000}k`}
          </span>
        </div>
      ))}
    </div>
  )
}
