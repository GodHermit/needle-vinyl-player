import type { ReactNode } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { Accordion } from 'radix-ui'
import {
  BUFFER_SECONDS,
  CROSSFADE_SECONDS,
  EDGE_FADE_SECONDS,
  QUIET_PEAK,
  QUIET_SECONDS,
} from '../lib/audio/constants'
import { BANDS, TONE_RANGE_DB } from '../lib/audio/tone'
import { cn } from '../lib/cn'
import { DESKTOP } from '../platform'

const ms = (seconds: number) => `${Math.round(seconds * 1000)} ms`
/** A real minus sign, as elsewhere on the page. */
const QUIET_LEVEL = `−${Math.round(-20 * Math.log10(QUIET_PEAK))} dBFS`

// Sentences that differ in the Mac app are whole strings: in pieces, the browser places the letters differently.

/** What the sound is at each stage. */
const FORMATS: [stage: string, format: string][] = [
  ['Turntable to computer', 'Uncompressed PCM over USB, usually 16-bit at 44.1 or 48 kHz'],
  DESKTOP
    ? ['macOS to Needle', '32-bit float PCM at the sample rate of the turntable']
    : ['Browser to Needle', '32-bit float PCM at the sample rate of the turntable, in blocks of 10 ms'],
  ['Buffer', `32-bit float stereo; ${Object.values(BUFFER_SECONDS).filter((s) => !DESKTOP || s > 0).map((s) => (s === 0 ? 'off' : ms(s))).join(', ')}`],
  ['Sound and volume', '32-bit float, still at the sample rate of the turntable'],
  ['Needle to output', '32-bit float, converted to the sample rate of the output if that is different'],
  ['Bluetooth', 'Compressed by the system for the way through the air, usually as AAC or SBC'],
]

interface Topic {
  id: string
  title: string
  body: ReactNode
}

const TOPICS: Topic[] = [
  {
    id: 'path',
    title: 'From the record to your headphones',
    body: (
      <ol>
        <li>
          <strong>The turntable</strong> turns the groove into digital sound and sends it over USB. To the computer it
          is an audio input, just like a microphone.
        </li>
        {DESKTOP ? (
          <li>
            <strong>macOS</strong> hands that sound straight to Needle. Needle switches on nothing that is made for calls,
            such as noise suppression and automatic volume, because that spoils music.
          </li>
        ) : (
          <li>
            <strong>The browser</strong> hands that sound to Needle. Needle asks it to switch off everything made for
            calls, such as noise suppression and automatic volume, because that spoils music.
          </li>
        )}
        <li>
          <strong>The buffer</strong> holds a short piece of the music, so that small hiccups do not reach your ears.
        </li>
        <li>
          <strong>Sound and volume</strong> are applied the way you set them.
        </li>
        <li>
          <strong>The output</strong> you chose plays the music. You can switch to another one while the record plays.
        </li>
      </ol>
    ),
  },
  {
    id: 'delay',
    title: 'Why the music comes slightly late',
    body: (
      <>
        <p>
          The turntable does not deliver its sound perfectly evenly. Needle therefore collects a little before it starts
          to play, normally {BUFFER_SECONDS.normal} seconds. If the next piece is late, there is still something to
          play. Bluetooth adds a delay of its own.
        </p>
        <p>
          There is a second reason. The turntable and the output each run on their own clock, and one is always a tiny
          bit faster. Over a whole side that adds up. The buffer takes up the difference, and Needle evens it out in a
          quiet moment, such as the pause between two songs.
        </p>
        <p>{`${DESKTOP ? 'You' : 'In Chrome on a computer you'} can make the buffer shorter or longer under “Show details”.`}</p>
      </>
    ),
  },
  {
    id: 'sound',
    title: 'What the sound settings change',
    body: (
      <>
        <p>
          <strong>Flat</strong> changes nothing. The music goes around the filters, so at 100% volume Needle passes it on
          exactly as it came from the turntable.
        </p>
        <p>
          <strong>Every other sound</strong> goes through ten filters, from deep bass to high treble. Each one makes its
          part of the music louder or quieter. If any part is raised, Needle turns everything down to match, so that
          loud music does not distort.
        </p>
      </>
    ),
  },
  {
    id: 'privacy',
    title: 'Why it asks for the microphone, and where the sound goes',
    body: (
      <>
        <p>
          {`${DESKTOP ? 'macOS has only one permission for all audio inputs, and it calls' : 'Browsers have only one permission for all audio inputs, and they call'}
          it “microphone”. Needle needs it to hear the turntable. It never picks a microphone for you, and it closes the
          input when you press Stop.`}
        </p>
        <p>
          {`The music goes from the input to the output and is then forgotten. Needle does not record it or send it
          anywhere. Only your settings are saved, ${DESKTOP ? 'on this Mac' : 'in this browser'}: the devices and their
          names, the sound, the volume, the buffer and how the page looks.`}
        </p>
      </>
    ),
  },
  {
    id: 'clicks',
    title: 'What to do about clicks and gaps',
    body: (
      <>
        <p>
          Some clicks are on the record itself: dust and scratches. The sound “Less crackle” makes them softer. For the
          rest, press “Show details” and see which number grows while you listen.
        </p>
        <ul>
          <li>
            <strong>Underruns:</strong> the turntable’s sound came too late. Choose the Long buffer.
          </li>
          <li>
            <strong>Output dropouts:</strong> the sound was lost after Needle, often on the way to a Bluetooth speaker.
            Move the speaker closer or use a cable. A longer buffer does not help here.
          </li>
        </ul>
        {DESKTOP ? (
          <p>Needle counts every gap it can see. What happens on the way through the air stays hidden from it.</p>
        ) : (
          <p>
            These numbers are complete only in Chrome on a computer, with the buffer on. Other browsers do not let Needle
            count every gap.
          </p>
        )}
      </>
    ),
  },
  {
    id: 'formats',
    title: 'In depth: formats and the path of the sound',
    body: (
      <>
        <table>
          <thead>
            <tr>
              <th scope="col">Stage</th>
              <th scope="col">Format</th>
            </tr>
          </thead>
          <tbody>
            {FORMATS.map(([stage, format]) => (
              <tr key={stage}>
                <th scope="row">{stage}</th>
                <td>{format}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {DESKTOP ? (
          <p>
            <strong>Capture.</strong> Core Audio, the sound system of macOS, delivers the samples to a process that does
            nothing but sound, so a busy window cannot hold them up. Nothing is encoded or compressed on the way, and a
            sample of up to 24 bits fits into a 32-bit float exactly.
          </p>
        ) : (
          <p>
            <strong>Capture.</strong> A MediaStreamTrackProcessor delivers the raw blocks to a worker, away from the page,
            so a busy page does not lose any. The worker passes them straight to the audio thread. Nothing is encoded or
            compressed on the way, and a 16-bit sample fits into a 32-bit float exactly.
          </p>
        )}
        <p>
          <strong>Buffer.</strong> {`${DESKTOP ? 'Needle' : 'An AudioWorklet'} writes at the pace of the turntable and reads at the pace of the
          output. Many players even out the two clocks by stretching the sound all the time. Needle leaves the samples
          alone. It waits until the input has stayed below `}{QUIET_LEVEL} for at least {QUIET_SECONDS} seconds, then skips
          or repeats a little with a crossfade of {ms(CROSSFADE_SECONDS)}.
        </p>
        <p>
          <strong>Sound.</strong> {BANDS.length} peaking filters in a row, from {BANDS[0]} Hz to{' '}
          {BANDS[BANDS.length - 1] / 1000} kHz, each up to ±{TONE_RANGE_DB} dB. Needle calculates the highest point of the
          whole curve and lowers the level by that much. Flat takes a separate way past the filters.
        </p>
        <p>
          <strong>Live bars.</strong> They are measured on a side branch, so they cannot affect what you hear.
        </p>
        {DESKTOP ? (
          <p>
            <strong>Backup engine.</strong> If the audio process does not start, the browser engine inside the app plays
            the music, as on the web. Needle then says so at the top of the page.
          </p>
        ) : (
          <p>
            <strong>Basic mode.</strong> Browsers without MediaStreamTrackProcessor connect the input themselves. They
            handle the buffer, the clocks and the sample rate, and Needle cannot see how. With the buffer set to Off,
            Chrome does the same.
          </p>
        )}
      </>
    ),
  },
  {
    id: 'quality',
    title: 'In depth: where quality is lost',
    body: (
      <>
        <p>
          {`${DESKTOP ? 'With' : 'In Chrome on a computer, with'} Flat and 100% volume, Needle sends out the same samples
          it receives. Quality is lost mostly before and after it.`}
        </p>
        <h4>Before Needle</h4>
        <ul>
          <li>
            <strong>The turntable</strong> sets the limit. Its needle, preamp and converter decide how good the sound can
            be, and nothing later can bring back what they miss.
          </li>
          <li>
            <strong>The system</strong> may change the input. On a Mac, set the microphone mode to Standard, because
            Voice Isolation removes parts of the music.
          </li>
          {!DESKTOP && (
            <li>
              <strong>The browser</strong> may receive only 16 bits per sample on some systems. That matters only for a
              turntable that sends 24 bits.
            </li>
          )}
        </ul>
        <h4>In Needle</h4>
        <ul>
          <li>
            <strong>Any sound except Flat</strong> changes the music on purpose, its phase included.
          </li>
          <li>
            <strong>Volume below 100%</strong> {`makes the samples smaller, so the output uses less of its range. ${
              DESKTOP
                ? 'Switch on “Use the volume of the output” under “Show details” to avoid that.'
                : 'Turn down the headphones or speakers instead.'
            }`}
          </li>
          <li>
            <strong>Fades and jumps</strong> touch a few samples: {ms(EDGE_FADE_SECONDS)} when the music starts or the
            buffer runs empty, {ms(CROSSFADE_SECONDS)} when the buffer is evened out.
          </li>
          <li>
            <strong>Underruns, overflows and lost blocks</strong> are real gaps. “Show details” counts them while
            the buffer is on, and all three should stay at 0.
          </li>
        </ul>
        <h4>After Needle</h4>
        <ul>
          <li>
            <strong>Bluetooth</strong> is usually the biggest loss, because it compresses the music. A cable avoids that.
          </li>
          <li>
            <strong>Different sample rates</strong> {`mean that every sample is calculated anew. The loss is small. ${
              DESKTOP
                ? 'With “Match the sample rate” under “Show details”, Needle avoids it wherever the output allows that.'
                : 'To avoid it, make “App rate” and “Output rate” under “Show details” the same; on a Mac you set the rates in Audio MIDI Setup.'
            }`}
          </li>
          <li>
            <strong>System effects</strong>, such as an equalizer or spatial audio, change the music after Needle.
          </li>
          {DESKTOP && (
            <li>
              <strong>Other apps</strong> mix their sounds into the music. Choose “Exclusive” to keep the output for
              Needle alone.
            </li>
          )}
        </ul>
      </>
    ),
  },
]

/** "How it works:" at the bottom of the page: closed topics to open, like the reference site. */
export function HowItWorks({ className }: { className?: string }) {
  return (
    <section aria-labelledby="how-it-works" className={className}>
      <h2 id="how-it-works" className="mb-2 text-base font-normal">
        How it works:
      </h2>
      <Accordion.Root type="multiple" className="flex flex-col gap-2">
        {TOPICS.map(({ id, title, body }) => (
          <Accordion.Item
            key={id}
            value={id}
            className="rounded-md border border-border transition-colors hover:border-border-strong has-[:focus-visible]:border-fg-emphasis"
          >
            <Accordion.Header className="m-0">
              <Accordion.Trigger className="group flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left font-medium outline-none sm:px-4">
                {title}
                <ChevronDownIcon
                  aria-hidden
                  className="text-muted transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                />
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Content
              className={cn(
                'px-3 pb-4 text-sm leading-6 sm:px-4 [&>*]:max-w-3xl [&>*+*]:mt-2 [&_li+li]:mt-2',
                '[&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5',
                '[&_h4]:font-semibold [&>*+h4]:mt-4 [&_table]:w-full [&_table+p]:mt-4',
                '[&_td]:py-1.5 [&_th]:py-1.5 [&_th]:pr-4 [&_th]:text-left [&_th]:align-top [&_th]:font-semibold',
                '[&_tr]:border-b [&_tr]:border-border',
              )}
            >
              {body}
            </Accordion.Content>
          </Accordion.Item>
        ))}
      </Accordion.Root>
    </section>
  )
}
