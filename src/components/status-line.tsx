import { cn } from '../lib/cn'
import { player, usePlayer } from '../state'
import { statusMessage } from './messages'
import { Badge, InfoTip } from './ui'

/** What is going on and what to do next, in one sentence. */
export function StatusLine({ className }: { className?: string }) {
  const message = usePlayer(statusMessage)
  const calm = usePlayer((s) => ['ready', 'starting', 'playing', 'quiet'].includes(s.status))
  return (
    <div className={cn('text-center text-sm', className)}>
      <p role="status" className={calm ? 'text-muted' : 'font-medium text-fg'}>
        {message}
      </p>
      {!player.canSetBuffer && (
        <p className="mt-2 inline-flex items-center gap-1">
          <Badge>Basic mode</Badge>
          <InfoTip label="Basic mode">
            <p>
              This browser does not give Needle direct access to the sound, so the browser manages
              the buffer itself. Small gaps are possible and cannot be counted.
            </p>
            <p>For the cleanest sound, open Needle in Chrome on a computer.</p>
          </InfoTip>
        </p>
      )}
    </div>
  )
}
