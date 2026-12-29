import { useEffect, useRef, useState } from 'react'
import { animate, useMotionValue, useReducedMotion } from 'motion/react'
import type { AnimationPlaybackControls, Easing, MotionValue } from 'motion/react'

/*
 * Ratchet physics for the digit windows.
 *
 * The drum's rotation is a continuous, unwrapped motion value measured in digits. Every change is
 * played as a ratchet stroke: the pawl lifts (tiny pull-back), the detent spring releases
 * (accelerating snap), the drum overshoots and an underdamped spring seats it in the detent.
 */

/** Released detent spring: accelerates into the next tooth. */
const SNAP: Easing = [0.55, 0, 1, 0.45]
/** Pawl lift before the stroke. */
const LIFT: Easing = [0.25, 1, 0.5, 1]
/** Underdamped (ζ ≈ 0.43) so the drum visibly bounces into the detent. */
const DETENT = { type: 'spring', stiffness: 1100, damping: 24, mass: 0.7 } as const
const OVERSHOOT = 0.09

interface Stroke {
  stop: () => void
}

/** Plays one ratchet stroke from the current rotation to `target` (in digits). */
function ratchet(rotation: MotionValue<number>, target: number): Stroke {
  const from = rotation.get()
  const distance = target - from
  const dir = Math.sign(distance)
  const teeth = Math.max(1, Math.round(Math.abs(distance)))
  let stopped = false
  let current: AnimationPlaybackControls | null = null

  const settle = () => {
    if (!stopped) current = animate(rotation, target, DETENT)
  }

  if (Math.abs(distance) < 0.5) {
    settle()
  } else {
    // One tooth: lift the pawl, then snap. More: click through each one.
    const keyframes = teeth === 1 ? [from, from - 0.06 * dir] : [from]
    const ease: Easing[] = teeth === 1 ? [LIFT] : []
    for (let tooth = 1; tooth < teeth; tooth++) {
      keyframes.push(from + (distance / teeth) * tooth)
      ease.push(SNAP)
    }
    keyframes.push(target + OVERSHOOT * dir)
    ease.push(SNAP)
    const times = keyframes.map((_, i) => i / (keyframes.length - 1))
    current = animate(rotation, keyframes, { duration: 0.07 + 0.07 * teeth, times, ease })
    current.finished.then(settle, () => {})
  }

  return {
    stop() {
      stopped = true
      current?.stop()
    },
  }
}

export interface RatchetDrum {
  /** Continuous drum rotation in digits (unwrapped). */
  rotation: MotionValue<number>
  /** Unwrapped integer the drum is heading to (≡ digit mod base). */
  target: number
}

/** Drives one drum with the digits 0 to `base` - 1, always the shortest way round. */
export function useRatchetDrum(digit: number, base: number): RatchetDrum {
  const reduceMotion = useReducedMotion()
  const rotation = useMotionValue(digit)

  // Unwrap the digit into a continuous target, so 9 → 0 advances.
  const [track, setTrack] = useState({ digit, target: digit })
  if (track.digit !== digit) {
    let delta = (digit - track.digit + base) % base
    if (delta > base / 2) delta -= base
    setTrack({ digit, target: track.target + delta })
  }
  const { target } = track

  const stroke = useRef<Stroke | null>(null)
  useEffect(() => {
    stroke.current?.stop()
    if (rotation.get() === target) return
    if (reduceMotion) {
      rotation.jump(target)
      return
    }
    stroke.current = ratchet(rotation, target)
  }, [target, rotation, reduceMotion])
  useEffect(() => () => stroke.current?.stop(), [])

  return { rotation, target }
}
