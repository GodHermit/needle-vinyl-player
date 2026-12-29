import { describe, expect, it } from 'vitest'
import { nextStatus } from './status'
import type { Status, StatusEvent } from './status'

const ALL: Status[] = [
  'needs-permission',
  'permission-denied',
  'no-turntable',
  'ready',
  'starting',
  'playing',
  'quiet',
  'low-signal',
  'input-lost',
  'output-lost',
  'error',
]

/** What each event does, per status. Statuses that are not listed stay as they are. */
const TRANSITIONS: [name: string, event: StatusEvent, changes: Partial<Record<Status, Status>>][] = [
  [
    'permission needed',
    { type: 'permission-needed' },
    {
      'permission-denied': 'needs-permission',
      'no-turntable': 'needs-permission',
      ready: 'needs-permission',
      'input-lost': 'needs-permission',
      'output-lost': 'needs-permission',
      error: 'needs-permission',
    },
  ],
  [
    'permission denied',
    { type: 'permission-denied' },
    Object.fromEntries(ALL.map((s) => [s, 'permission-denied'])),
  ],
  [
    'devices listed, turntable found',
    { type: 'devices', ready: true },
    { 'needs-permission': 'ready', 'permission-denied': 'ready', 'no-turntable': 'ready' },
  ],
  [
    'devices listed, no turntable',
    { type: 'devices', ready: false },
    { 'needs-permission': 'no-turntable', 'permission-denied': 'no-turntable', ready: 'no-turntable' },
  ],
  [
    'user picked a device',
    { type: 'devices', ready: true, chosen: true },
    {
      'needs-permission': 'ready',
      'permission-denied': 'ready',
      'no-turntable': 'ready',
      'output-lost': 'ready',
      error: 'ready',
    },
  ],
  [
    'start',
    { type: 'start' },
    { ready: 'starting', 'input-lost': 'starting', 'output-lost': 'starting', error: 'starting' },
  ],
  ['started', { type: 'started' }, { starting: 'playing' }],
  ['music', { type: 'signal', kind: 'normal' }, { quiet: 'playing', 'low-signal': 'playing' }],
  ['quiet', { type: 'signal', kind: 'quiet' }, { playing: 'quiet', 'low-signal': 'quiet' }],
  ['faint', { type: 'signal', kind: 'low' }, { playing: 'low-signal', quiet: 'low-signal' }],
  [
    'stop',
    { type: 'stop', ready: true },
    { starting: 'ready', playing: 'ready', quiet: 'ready', 'low-signal': 'ready', 'input-lost': 'ready' },
  ],
  [
    'stop without a turntable',
    { type: 'stop', ready: false },
    {
      starting: 'no-turntable',
      playing: 'no-turntable',
      quiet: 'no-turntable',
      'low-signal': 'no-turntable',
      'input-lost': 'no-turntable',
    },
  ],
  [
    'turntable lost',
    { type: 'input-lost' },
    { starting: 'input-lost', playing: 'input-lost', quiet: 'input-lost', 'low-signal': 'input-lost' },
  ],
  ['output lost', { type: 'output-lost' }, Object.fromEntries(ALL.map((s) => [s, 'output-lost']))],
  ['failed', { type: 'failed' }, Object.fromEntries(ALL.map((s) => [s, 'error']))],
]

describe.each(TRANSITIONS)('%s', (_name, event, changes) => {
  it.each(ALL)('from %s', (status) => {
    expect(nextStatus(status, event)).toBe(changes[status] ?? status)
  })
})
