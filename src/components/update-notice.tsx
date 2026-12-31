import { canStop } from '../lib/audio/status'
import { usePlayer } from '../state'
import { update, useUpdate } from '../state/updates'
import { Button, FloatingNotice } from './ui'

/** Offers a new version, but never while a record plays. */
export function UpdateNotice() {
  const ready = useUpdate((s) => s.ready)
  const stopped = usePlayer((s) => !canStop(s.status))
  return (
    <FloatingNotice text={ready && stopped && 'Update ready'}>
      <Button variant="primary" onClick={update}>
        Update
      </Button>
    </FloatingNotice>
  )
}
