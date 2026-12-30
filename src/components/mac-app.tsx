import { DownloadIcon } from 'lucide-react'
import { MAC_APP, REPOSITORY } from '../links'
import { Dialog, DialogContent, DialogTrigger } from './ui'
import { buttonVariants } from './ui/variants'

/** An iPad calls itself a Mac, but can be touched with more than one finger. */
const onMac = () => navigator.platform.startsWith('Mac') && navigator.maxTouchPoints < 2

/** In a tab of its own, which closes by itself: an error page must not replace this one while a record plays. */
function download(): void {
  const link = document.createElement('a')
  Object.assign(link, { href: MAC_APP, target: '_blank', rel: 'noopener noreferrer' })
  link.click()
}

const STEPS = [
  { title: 'Install', text: 'Open “Needle-mac.dmg” and drag Needle into Applications.' },
  {
    title: 'Open it once',
    text: 'macOS stops it, because Needle is not registered with Apple. Close that message.',
  },
  {
    title: 'Allow it',
    text: 'In System Settings, open Privacy & Security, scroll down and press Open Anyway. Every new version needs this once.',
  },
  { title: 'Allow audio input', text: 'macOS calls the turntable a microphone. Then press Play.' },
]

/** Downloads the Mac app and explains how to open it. Only on a Mac, where it can be used. */
export function MacApp() {
  if (!onMac()) return null
  return (
    <Dialog onOpenChange={(open) => open && download()}>
      <DialogTrigger className={buttonVariants()}>
        <DownloadIcon aria-hidden className="size-5" />
        Mac app
      </DialogTrigger>
      <DialogContent title="Needle for Mac">
        <p className="mt-0 mb-2">
          The download starts by itself. If it does not,{' '}
          <a href={MAC_APP} target="_blank" rel="noopener noreferrer">
            download it here
          </a>
          .
        </p>
        <p className="mt-0 mb-5 text-sm text-muted">For Macs with Apple silicon and macOS 13 or newer. About 120 MB.</p>
        <ol className="m-0 flex flex-col gap-3">
          {STEPS.map(({ title, text }, i) => (
            <li key={title} className="flex gap-3">
              <span
                aria-hidden
                className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-sm font-semibold"
              >
                {i + 1}
              </span>
              <div>
                <h3 className="m-0 text-base font-semibold">{title}</h3>
                <p className="m-0 text-muted">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-5 mb-0 text-sm text-muted">
          It adds Spatial Audio for AirPods and more control over the output.{' '}
          <a href={`${REPOSITORY}#the-mac-app`} target="_blank" rel="noopener noreferrer">
            Compare it with the browser
          </a>
        </p>
      </DialogContent>
    </Dialog>
  )
}
