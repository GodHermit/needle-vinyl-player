import { AudioLinesIcon } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { Transition } from 'motion/react'
import { cn } from '../lib/cn'
import { cellVariants } from './ui'

/** Switching off: the filament cools — dimmer, redder, slowly fading. */
const COOL: Transition = { duration: 0.6, ease: [0.3, 0, 0.2, 1] }

/**
 * The light of a lit lamp: bloom, halo and bulb layers (look in index.css `.lamp-*`).
 * Mounting = switch-on (white flash, flicker, springy pop), unmounting = cooling fade;
 * while lit the halo breathes.
 */
function LampGlow() {
  const reduce = useReducedMotion()
  if (reduce) {
    return (
      <>
        <motion.span aria-hidden className="lamp-layer lamp-pool" exit={{ opacity: 0 }} />
        <motion.span aria-hidden className="lamp-layer lamp-bloom" exit={{ opacity: 0 }} />
        <motion.span aria-hidden className="lamp-layer lamp-halo" exit={{ opacity: 0 }} />
        <motion.span aria-hidden className="lamp-layer lamp-bulb" exit={{ opacity: 0 }} />
      </>
    )
  }
  return (
    <>
      {/* Light thrown at an angle onto the panel: grows out after the bulb catches. */}
      <motion.span
        aria-hidden
        className="lamp-layer lamp-pool"
        initial={{ opacity: 0, scale: 0.5 }}
        animate={{ opacity: [0, 1, 0.8, 1], scale: 1 }}
        exit={{ opacity: 0, scale: 0.85, transition: COOL }}
        transition={{
          opacity: { duration: 0.8, times: [0, 0.3, 0.6, 1], ease: 'easeOut', delay: 0.04 },
          scale: { type: 'spring', stiffness: 140, damping: 16 },
        }}
      />
      <motion.span
        aria-hidden
        className="lamp-layer lamp-bloom"
        initial={{ opacity: 0, scale: 0.3 }}
        animate={{ opacity: [0, 1, 0.75, 1], scale: [0.3, 1.1, 1] }}
        exit={{ opacity: 0, scale: 0.8, transition: COOL }}
        transition={{
          opacity: { duration: 0.9, times: [0, 0.25, 0.6, 1], ease: 'easeOut' },
          // Timed, not a spring: motion's springs take only two keyframes.
          scale: { duration: 0.6, times: [0, 0.5, 1], ease: 'easeOut' },
        }}
      />
      <motion.span
        aria-hidden
        className="lamp-layer lamp-halo"
        initial={{ opacity: 0, scale: 0.4 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.7, filter: 'saturate(1.6) hue-rotate(-14deg)', transition: COOL }}
        transition={{
          opacity: { duration: 0.12 },
          scale: { type: 'spring', stiffness: 380, damping: 12 },
        }}
      >
        {/* Breathing: a slow shimmer while the lamp stays lit. */}
        <span className="lamp-layer lamp-halo lamp-breath" />
      </motion.span>
      <motion.span
        aria-hidden
        className="lamp-layer lamp-bulb"
        initial={{ opacity: 0, scale: 0.8, filter: 'brightness(2.4) saturate(0.2)' }}
        animate={{
          // Incandescent catch: on, a quick dip, then steady.
          opacity: [0, 1, 0.55, 1],
          scale: 1,
          filter: 'brightness(1) saturate(1)',
        }}
        exit={{
          opacity: 0,
          scale: 0.94,
          filter: 'brightness(0.85) saturate(1.8) hue-rotate(-16deg)',
          transition: COOL,
        }}
        transition={{
          opacity: { duration: 0.32, times: [0, 0.18, 0.4, 1], ease: 'easeOut' },
          scale: { type: 'spring', stiffness: 600, damping: 13 },
          filter: { duration: 0.7, ease: 'easeOut' },
        }}
      />
    </>
  )
}

/** One large lamp, lit while sound is playing. Decorative: the status line says the same in words. */
export function Lamp({ lit, className }: { lit: boolean; className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-lit={lit ? '' : undefined}
      className={cellVariants({
        round: true,
        className: cn(
          'lamp lamp-large',
          lit && 'border-transparent text-lamp-letter',
          className,
        ),
      })}
    >
      <AnimatePresence>{lit && <LampGlow />}</AnimatePresence>
      <AudioLinesIcon className="size-7 sm:size-9" />
    </div>
  )
}
