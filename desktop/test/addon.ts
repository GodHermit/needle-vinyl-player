import { createRequire } from 'node:module'
import type { RingBuffer } from '../../src/lib/audio/ring-buffer'
import type { Addon } from '../engine/addon'

export const addon = createRequire(import.meta.url)('../dist/needle.node') as Addon & { RingBuffer: typeof RingBuffer }
