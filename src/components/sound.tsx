import { useId, useState } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { BANDS, FLAT, TONE_PRESETS, TONE_RANGE_DB, presetOf } from '../lib/audio/tone'
import type { TonePreset } from '../lib/audio/tone'
import { cn } from '../lib/cn'
import { player, usePlayer } from '../state'
import { SectionLabel } from './section-label'
import { Button, ChoiceGroup, ChoiceItem, Fader } from './ui'

const PRESET_NAMES: Record<TonePreset, string> = {
  flat: 'Flat',
  warm: 'Warm',
  bass: 'More bass',
  voice: 'Clear voices',
  bright: 'Bright',
  crackle: 'Less crackle',
  low: 'Quiet listening',
}

const hertz = (band: number) => (band < 1000 ? `${band} Hz` : `${band / 1000} kHz`)
const decibels = (gain: number) => `${gain > 0 ? '+' : gain < 0 ? '−' : ''}${Math.abs(gain)} dB`

/** Bass to treble: presets with one click, and a fader for each band for whoever wants more. */
export function Sound({ className }: { className?: string }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const { tone, customTone } = usePlayer(useShallow(({ tone, customTone }) => ({ tone, customTone })))
  const choose = (name: string) =>
    player.setTone(name === 'custom' ? (customTone ?? FLAT) : TONE_PRESETS[name as TonePreset])

  return (
    <section aria-labelledby={`${id}-label`} className={cn('min-w-0', className)}>
      <SectionLabel
        id={`${id}-label`}
        info={
          <>
            <p>Flat leaves the music exactly as it is on the record.</p>
            <p>
              Where you raise something, everything gets a little quieter, so that loud music does
              not distort. Turn up your speakers or headphones instead.
            </p>
            <p>“Custom” is the last sound you set with the sliders under “Adjust”.</p>
            <p>“Quiet listening” lifts what the ear misses at a low volume.</p>
          </>
        }
      >
        Sound:
      </SectionLabel>
      <div className="mt-2 flex flex-wrap gap-2">
        <ChoiceGroup
          aria-labelledby={`${id}-label`}
          value={presetOf(tone) ?? 'custom'}
          onValueChange={choose}
          className="flex flex-wrap gap-2"
        >
          {Object.entries(PRESET_NAMES).map(([name, text]) => (
            <ChoiceItem key={name} value={name} className="h-10 px-3 font-medium">
              {text}
            </ChoiceItem>
          ))}
          {/* Always there: if it appeared during a drag, it could push the faders away from the pointer. */}
          <ChoiceItem value="custom" disabled={!customTone} className="h-10 px-3 font-medium">
            Custom
          </ChoiceItem>
        </ChoiceGroup>
        <Button
          className="border-transparent hover:border-transparent"
          aria-expanded={open}
          aria-controls={`${id}-faders`}
          onClick={() => setOpen(!open)}
        >
          Adjust
          <ChevronDownIcon
            aria-hidden
            className={cn('transition-transform motion-reduce:transition-none', open && 'rotate-180')}
          />
        </Button>
      </div>
      <div id={`${id}-faders`} hidden={!open} className="mt-4 rounded-md border border-border p-4 sm:p-6">
        <div role="group" aria-label="Bands" className="flex justify-between">
          {BANDS.map((band, i) => (
            <Fader
              key={band}
              label={hertz(band)}
              text={decibels(tone[i])}
              value={tone[i]}
              range={TONE_RANGE_DB}
              onValueChange={(gain) => player.setTone(tone.with(i, gain))}
            />
          ))}
        </div>
        <div className="mt-4 flex justify-center">
          <Button onClick={() => player.setTone(FLAT)}>
            Reset
          </Button>
        </div>
      </div>
    </section>
  )
}
