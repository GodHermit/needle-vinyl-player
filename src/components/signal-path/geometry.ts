/** Where the wires leave and enter a block, as a share of its height: left channel, right channel. */
export type Contacts = readonly [left: number, right: number]

/** Smooth wire from edge to edge of a 100 × 100 box, stretched to the space between two blocks. */
export function wirePath(from: number, to: number, vertical: boolean): string {
  return vertical ? `M${from} 0C${from} 50 ${to} 50 ${to} 100` : `M0 ${from}C50 ${from} 50 ${to} 100 ${to}`
}
