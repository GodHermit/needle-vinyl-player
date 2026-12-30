import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { Notebook, Notes } from './output-device'

const NOTHING: Notes = { rates: {}, defaultOutput: null }

/** Notes in a file. Damaged or missing means that there is nothing to put back. */
export function notebookIn(file: string | undefined): Notebook {
  let notes = NOTHING
  try {
    if (file) notes = parse(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    // The first start, or a damaged file.
  }
  return {
    read: () => notes,
    write(next) {
      notes = next
      if (!file) return
      try {
        // In one step, so that a crash never leaves half a file.
        writeFileSync(`${file}.new`, JSON.stringify(next))
        renameSync(`${file}.new`, file)
      } catch (error) {
        console.error(error)
      }
    },
  }
}

function parse(saved: Partial<Notes> | null): Notes {
  const { rates, defaultOutput } = saved ?? {}
  return {
    rates: Object.fromEntries(Object.entries(rates ?? {}).filter(([, note]) => note?.from > 0 && note?.to > 0)),
    defaultOutput: typeof defaultOutput?.from === 'string' && typeof defaultOutput.to === 'string' ? defaultOutput : null,
  }
}
