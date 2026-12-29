import type { SignalKind } from './signal-monitor'

export type Status =
  | 'needs-permission'
  | 'permission-denied'
  | 'no-turntable'
  | 'ready'
  | 'starting'
  | 'playing'
  | 'quiet'
  | 'low-signal'
  | 'input-lost'
  | 'output-lost'
  | 'error'

export type StatusEvent =
  | { type: 'permission-needed' }
  | { type: 'permission-denied' }
  /** The device list or the selection changed; `chosen` when the user picked something. */
  | { type: 'devices'; ready: boolean; chosen?: boolean }
  | { type: 'start' }
  | { type: 'started' }
  | { type: 'signal'; kind: SignalKind }
  | { type: 'stop'; ready: boolean }
  | { type: 'input-lost' }
  | { type: 'output-lost' }
  | { type: 'failed' }

const SIGNAL_STATUS = { normal: 'playing', quiet: 'quiet', low: 'low-signal' } as const

/** Sound is coming out (or would be, if the record were not silent). */
export function isPlaying(status: Status): boolean {
  return status === 'playing' || status === 'quiet' || status === 'low-signal'
}

/** Play has been pressed and not taken back. */
export function isActive(status: Status): boolean {
  return status === 'starting' || isPlaying(status)
}

/** Every status change of the app. Events that make no sense in a status leave it as it is. */
export function nextStatus(status: Status, event: StatusEvent): Status {
  const idle = event.type === 'devices' || event.type === 'stop' ? (event.ready ? 'ready' : 'no-turntable') : status
  switch (event.type) {
    case 'permission-needed':
      return isActive(status) ? status : 'needs-permission'
    case 'permission-denied':
      return 'permission-denied'
    case 'devices':
      if (isActive(status) || status === 'input-lost') return status
      // Keep a message on screen until the user reacts to it.
      if ((status === 'output-lost' || status === 'error') && !event.chosen) return status
      return idle
    case 'start':
      return status === 'ready' ||
        status === 'input-lost' ||
        status === 'output-lost' ||
        status === 'error'
        ? 'starting'
        : status
    case 'started':
      return status === 'starting' ? 'playing' : status
    case 'signal':
      return isPlaying(status) ? SIGNAL_STATUS[event.kind] : status
    case 'stop':
      return isActive(status) || status === 'input-lost' ? idle : status
    case 'input-lost':
      return isActive(status) ? 'input-lost' : status
    case 'output-lost':
      return 'output-lost'
    case 'failed':
      return 'error'
  }
}
