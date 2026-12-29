import { describe, expect, it } from 'vitest'
import { captureFailure, captureWarnings } from './session'

describe('captureWarnings', () => {
  it('is empty when the browser left the sound alone', () => {
    const clean = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    expect(captureWarnings(clean, 2)).toEqual([])
  })

  it('names all processing that stayed on, and mono input', () => {
    const processed = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      voiceIsolation: true,
    }
    expect(captureWarnings(processed, 1)).toEqual([
      'echo-cancellation',
      'noise-suppression',
      'auto-gain',
      'voice-isolation',
      'mono',
    ])
  })
})

describe('captureFailure', () => {
  it.each([
    ['NotAllowedError', 'permission'],
    ['NotFoundError', 'input-missing'],
    ['OverconstrainedError', 'input-missing'],
    ['NotReadableError', 'input-busy'],
    ['TypeError', 'unknown'],
  ])('%s means %s', (name, kind) => {
    expect(captureFailure(new DOMException('', name)).kind).toBe(kind)
  })
})
