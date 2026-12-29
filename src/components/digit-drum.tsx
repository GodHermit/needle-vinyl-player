import { useId, useRef } from 'react'
import { motion, useMotionValueEvent, useTransform } from 'motion/react'
import type { MotionValue } from 'motion/react'
import { cn } from '../lib/cn'
import { Cell } from './ui'
import { useRatchetDrum } from './use-ratchet-drum'

/** Drum curvature between adjacent digits (exaggerated so 3 visible digits read as a cylinder). */
const DIGIT_ANGLE = Math.PI / 5
const SIN_DIGIT_ANGLE = Math.sin(DIGIT_ANGLE)
const RAD_TO_DEG = 180 / Math.PI
/** Digits rendered either side of the target: the longest jump (5) plus the visible ±2. */
const RENDER_RADIUS = 7

/*
 * Motion blur: a vertical-only Gaussian blur whose strength follows the drum's speed
 * (digits per second). A single click stays nearly crisp, long spins smear.
 */
const BLUR_PER_SPEED = 0.12
const MAX_BLUR = 3
/** Below this the filter is removed entirely so resting digits render sharp. */
const MIN_BLUR = 0.35

function DrumDigit({ index, base, rotation }: { index: number; base: number; rotation: MotionValue<number> }) {
  const transform = useTransform(rotation, (r) => {
    const d = Math.max(-2.6, Math.min(2.6, index - r))
    const y = Math.sin(d * DIGIT_ANGLE) / SIN_DIGIT_ANGLE
    return `translateY(calc(var(--pitch) * ${y.toFixed(4)})) rotateX(${(-d * DIGIT_ANGLE * RAD_TO_DEG).toFixed(2)}deg)`
  })
  const opacity = useTransform(rotation, (r) => {
    const a = Math.abs(index - r)
    if (a >= 2) return 0
    return a <= 1 ? 1 - 0.45 * a : 0.55 * (2 - a)
  })
  return (
    <motion.span
      className="absolute inset-x-0 top-1/2 -mt-[calc(var(--pitch)/2)] flex h-(--pitch) items-center justify-center tabular-nums backface-hidden"
      style={{ transform, opacity }}
    >
      {((index % base) + base) % base}
    </motion.span>
  )
}

/** The ring of digits seen through the window, behind the (transparent) cells. */
function DrumDigits({ rotation, target, base }: { rotation: MotionValue<number>; target: number; base: number }) {
  const digits = Array.from({ length: 2 * RENDER_RADIUS + 1 }, (_, i) => target - RENDER_RADIUS + i)

  // useId() may contain characters that break `url(#…)` references.
  const filterId = `drum-blur${useId().replace(/[^\w-]/g, '')}`
  const boxRef = useRef<HTMLDivElement>(null)
  const blurRef = useRef<SVGFEGaussianBlurElement>(null)

  // Written straight to the DOM every frame (no React renders while the drum spins).
  const setBlur = (sigma: number) => {
    const on = sigma >= MIN_BLUR
    blurRef.current?.setAttribute('stdDeviation', on ? `0 ${sigma.toFixed(2)}` : '0')
    if (boxRef.current) boxRef.current.style.filter = on ? `url(#${filterId})` : ''
  }
  useMotionValueEvent(rotation, 'change', () => {
    setBlur(Math.min(MAX_BLUR, Math.abs(rotation.getVelocity()) * BLUR_PER_SPEED))
  })
  // The last frame of a stroke can still report speed; once it ends, the drum is at rest.
  useMotionValueEvent(rotation, 'animationComplete', () => setBlur(0))
  useMotionValueEvent(rotation, 'animationCancel', () => setBlur(0))

  return (
    <div
      ref={boxRef}
      className="absolute inset-0"
      style={{
        perspective: '320px',
        maskImage: 'linear-gradient(to bottom, transparent, #000 24%, #000 76%, transparent)',
      }}
    >
      <svg className="absolute size-0" focusable="false">
        <filter id={filterId} x="0" y="-25%" width="100%" height="150%" colorInterpolationFilters="sRGB">
          <feGaussianBlur ref={blurRef} stdDeviation="0" />
        </filter>
      </svg>
      {digits.map((index) => (
        <DrumDigit key={index} index={index} base={base} rotation={rotation} />
      ))}
    </div>
  )
}

/** 44px cells below `sm`, 58px tape cells above; --pitch is the digit spacing (borders collapse). */
const cellSize = 'size-11 sm:size-[58px]'

/** One digit of the clock: three stacked cells with a drum of digits behind them. */
export function DigitDrum({ digit, base = 10, className }: { digit: number; base?: number; className?: string }) {
  const { rotation, target } = useRatchetDrum(digit, base)
  return (
    <div
      data-digit={digit}
      className={cn('relative text-2xl font-medium [--pitch:42px] sm:text-3xl sm:[--pitch:56px]', className)}
    >
      <DrumDigits rotation={rotation} target={target} base={base} />
      <div className="flex flex-col [&>*]:rounded-none [&>*]:bg-transparent [&>*:not(:first-child)]:-mt-0.5">
        <Cell className={cellSize} />
        <Cell active className={cellSize} />
        <Cell className={cellSize} />
      </div>
    </div>
  )
}
