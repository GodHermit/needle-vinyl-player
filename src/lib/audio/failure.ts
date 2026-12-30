export type FailureKind =
  | 'permission'
  | 'input-missing'
  | 'input-busy'
  | 'input-silent'
  | 'output'
  | 'unknown'

export class AudioFailure extends Error {
  readonly kind: FailureKind

  constructor(kind: FailureKind, cause?: unknown) {
    super(`${kind}${cause === undefined ? '' : `: ${String(cause)}`}`, { cause })
    this.kind = kind
  }
}

export function asFailure(error: unknown): AudioFailure {
  return error instanceof AudioFailure ? error : new AudioFailure('unknown', error)
}
