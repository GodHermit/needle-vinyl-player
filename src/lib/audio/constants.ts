/**
 * How full the ring buffer is when sound starts. With a Bluetooth speaker the fill dipped by up to
 * 350 ms, and the clocks may drift 150 ms over a record side: more than Short is made for. Tiny and
 * off are for trying out how little delay is possible; off leaves the ring buffer out.
 */
export const BUFFER_SECONDS = { off: 0, tiny: 0.1, short: 0.3, normal: 0.6, long: 1.5 } as const

export type BufferSize = keyof typeof BUFFER_SECONDS

/** From none to the longest. */
export const BUFFER_SIZES = Object.keys(BUFFER_SECONDS) as BufferSize[]

/** The most the ring buffer holds, whatever its setting. */
export const BUFFER_CAPACITY_SECONDS = 3

/** Fade at an underrun and when sound starts. Also the audio kept back so there is something left to fade. */
export const EDGE_FADE_SECONDS = 0.005
/** Crossfade that hides a jump inside the buffer. */
export const CROSSFADE_SECONDS = 0.01

/** Peak level below which vinyl counts as quiet (surface noise, no music): -50 dBFS. */
export const QUIET_PEAK = 10 ** (-50 / 20)
/** How long it must stay quiet before the buffer may be re-centred. */
export const QUIET_SECONDS = 2
/**
 * The fill is averaged over this long before it is compared with the target. A single reading is
 * useless: the output reads in bursts, so the fill swings by tens of ms all the time.
 */
export const FILL_AVERAGE_SECONDS = 1
/** Re-centre only when the average fill is further than this from the target. */
export const RECENTRE_TOLERANCE_SECONDS = 0.02

/** Level reports per second from the audio thread (at most 30). */
export const REPORTS_PER_SECOND = 25

/** Gain ramp for volume changes, stopping and switching outputs. */
export const GAIN_RAMP_SECONDS = 0.03

/** Audio blocks (10 ms each in Chrome) the browser may queue before it drops any. */
export const CAPTURE_QUEUE_BLOCKS = 100
