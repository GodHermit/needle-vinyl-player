import { describeRingBuffer } from '../../src/lib/audio/ring-buffer.cases'
import { addon } from './addon'

// The C++ version has to do the same as the one of the web version.
describeRingBuffer(addon.RingBuffer)
