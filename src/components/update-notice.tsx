import { canStop } from '../lib/audio/status'
import { usePlayer } from '../state'
import { update, useUpdate } from '../state/updates'
import { Button } from './ui'

/** Offers a new version, but never while a record plays. It floats, so that nothing moves for it. */
export function UpdateNotice() {
  const ready = useUpdate((s) => s.ready)
  const stopped = usePlayer((s) => !canStop(s.status))
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-4 z-40 flex justify-center">
      {ready && stopped && (
        <div className="pointer-events-auto flex items-center gap-4 rounded-md border border-border bg-bg py-2 pr-2 pl-4 shadow-menu">
          <span className="font-medium">Update ready</span>
          <Button variant="primary" onClick={update}>
            Update
          </Button>
        </div>
      )}
    </div>
  )
}
