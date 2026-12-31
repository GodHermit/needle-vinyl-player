import { DESKTOP, onMac } from '../platform'
import { player } from '../state'
import { Badge, InfoTip } from './ui'

/** Says so when the sound does not take the best way it could. */
export function BasicMode({ className }: { className?: string }) {
  if (DESKTOP && window.needle?.native === false) {
    return (
      <div className={className}>
        <div className="flex items-center justify-center gap-1">
          <Badge>Backup engine</Badge>
          <InfoTip label="Backup engine">
            <p>
              Needle’s own audio engine did not start, so the browser engine inside the app plays the music. It works
              the same way as Needle on the web.
            </p>
            <p>To try again, quit Needle and open it once more.</p>
          </InfoTip>
        </div>
      </div>
    )
  }
  if (player.canSetBuffer) return null
  return (
    <div className={className}>
      <div className="flex items-center justify-center gap-1">
        <Badge>Basic mode</Badge>
        <InfoTip label="Basic mode">
          <p>
            This browser does not give Needle direct access to the sound, so the browser manages the
            buffer itself. Small gaps are possible and cannot be counted.
          </p>
          <p>{`For the cleanest sound, open Needle in Chrome on a computer${onMac() ? ', or use the Mac app' : ''}.`}</p>
        </InfoTip>
      </div>
    </div>
  )
}
