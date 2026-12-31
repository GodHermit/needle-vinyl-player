import { DownloadIcon } from 'lucide-react'
import { MAC_APP, REPOSITORY } from '../links'
import { DESKTOP, onMac } from '../platform'
import { downloadMacApp } from './download-mac-app'
import { Dialog, DialogContent, DialogTrigger } from './ui'
import { buttonVariants } from './ui/variants'

const FIRST_STEPS = [
  { title: 'Install', text: 'Open “Needle-mac.dmg” and drag Needle into Applications.' },
  {
    title: 'Open it once',
    text: 'macOS stops it, because Needle is not registered with Apple. Close that message.',
  },
  {
    title: 'Allow it',
    text: 'In System Settings, open Privacy & Security, scroll down and press Open Anyway.',
  },
  { title: 'Allow audio input', text: 'macOS calls the turntable a microphone. Then press Play.' },
]

/** In the Mac app itself, a newer version replaces it. */
const STEPS = DESKTOP
  ? [
      { title: 'Install', text: 'Quit Needle, open “Needle-mac.dmg” and drag Needle into Applications. Choose Replace.' },
      ...FIRST_STEPS.slice(1, 3),
      { title: 'Allow audio input', text: 'macOS may ask for the microphone again.' },
    ]
  : FIRST_STEPS

/** What to do with the downloaded file. */
export function InstallSteps() {
  return (
    <>
      <p className="mt-0 mb-2">
        The download starts by itself. If it does not,{' '}
        <a href={MAC_APP} target="_blank" rel="noopener noreferrer">
          download it here
        </a>
        .
      </p>
      <p className="mt-0 mb-5 text-sm text-muted">
        {DESKTOP
          ? 'About 120 MB. Read all the steps first, because Needle has to be closed for them.'
          : 'For Macs with Apple silicon and macOS 13 or newer. About 120 MB.'}
      </p>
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
    </>
  )
}

/** Downloads the Mac app and explains how to open it. Only on a Mac, where it can be used. */
export function MacApp() {
  if (!onMac()) return null
  return (
    <Dialog onOpenChange={(open) => open && downloadMacApp()}>
      <DialogTrigger className={buttonVariants()}>
        <DownloadIcon aria-hidden className="size-5" />
        Mac app
      </DialogTrigger>
      <DialogContent title="Needle for Mac">
        <InstallSteps />
        <p className="mt-5 mb-0 text-sm text-muted">
          It adds Spatial Audio for AirPods and more control over the output.{' '}
          <a href={`${REPOSITORY}#browser-or-mac-app`} target="_blank" rel="noopener noreferrer">
            Compare it with the browser
          </a>
        </p>
      </DialogContent>
    </Dialog>
  )
}
