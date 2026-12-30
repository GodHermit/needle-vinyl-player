const STEP_MS = 20

/** Asks again and again. False when it did not happen in time. */
export async function until(done: () => boolean, patienceMs: number): Promise<boolean> {
  for (let waited = 0; !done(); waited += STEP_MS) {
    if (waited >= patienceMs) return false
    await new Promise((resolve) => setTimeout(resolve, STEP_MS))
  }
  return true
}
