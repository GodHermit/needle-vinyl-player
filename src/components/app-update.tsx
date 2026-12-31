import { useId, useState } from 'react'
import { canStop } from '../lib/audio/status'
import { usePlayer } from '../state'
import { checkForUpdate, setAutomatic, useAppUpdate } from '../state/app-updates'
import { downloadMacApp } from './download-mac-app'
import { InstallSteps } from './mac-app'
import { SETTINGS_BUTTON } from './settings-button'
import { Button, Dialog, DialogContent, FloatingNotice, Label, Switch } from './ui'

// Only in the Mac app.

function downloadByHand(): void {
  downloadMacApp()
  useAppUpdate.setState({ installing: true })
}

const restart = () => window.needle!.installUpdate()

/** The button that was pressed is gone; the keyboard goes on where the new version can still be found. */
const focusSettings = () => document.getElementById(SETTINGS_BUTTON)?.focus()

function postpone(): void {
  useAppUpdate.setState(({ version }) => ({ later: version }))
  focusSettings()
}

const useStopped = () => usePlayer((s) => !canStop(s.status))

/** Tells about a new version, but never while a record plays. */
export function AppUpdateNotice() {
  const { version, stage, later, installing } = useAppUpdate()
  const stopped = useStopped()
  const shown = stopped && !installing && version !== null && version !== later && stage !== 'downloading'
  return (
    <>
      <FloatingNotice text={shown && `Needle ${version} is ${stage === 'ready' ? 'ready' : 'available'}`}>
        <Button onClick={postpone}>Later</Button>
        {stage === 'ready' ? (
          <Button variant="primary" onClick={restart}>
            Restart
          </Button>
        ) : (
          <Button variant="primary" onClick={downloadByHand}>
            Download
          </Button>
        )}
      </FloatingNotice>
      <Dialog open={installing} onOpenChange={(open) => useAppUpdate.setState({ installing: open, later: version })}>
        <DialogContent
          title={`Install Needle ${version ?? ''}`}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            focusSettings()
          }}
        >
          <p className="mt-0 mb-2">Needle cannot install this version by itself, so it has to be downloaded once again.</p>
          <InstallSteps />
        </DialogContent>
      </Dialog>
    </>
  )
}

const RESULTS = {
  idle: 'Needle asks GitHub for the newest version.',
  checking: 'Checking…',
  done: 'There is no new version to download.',
  failed: 'The check did not work. Try again later.',
}

const STAGES = {
  downloading: (version: string) => `Downloading Needle ${version}…`,
  ready: (version: string) => `Needle ${version} is ready. It is installed when you quit Needle.`,
  'by-hand': (version: string) => `Needle ${version} is available.`,
}

/** Whether Needle looks for new versions by itself, and a button to do it now. */
export function AppUpdateSettings() {
  const id = useId()
  const { automatic, version, stage } = useAppUpdate()
  const stopped = useStopped()
  const [result, setResult] = useState<keyof typeof RESULTS>('idle')
  const downloading = version !== null && stage === 'downloading'

  const check = () => {
    if (result === 'checking' || downloading) return
    setResult('checking')
    checkForUpdate().then(
      () => setResult('done'),
      () => setResult('failed'),
    )
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor={`${id}-automatic`} className="mb-0 cursor-pointer">
          Update automatically
        </Label>
        <Switch id={`${id}-automatic`} checked={automatic} onCheckedChange={setAutomatic} />
      </div>
      <p aria-live="polite" className="m-0 text-sm text-muted">
        {version && (downloading || result === 'idle' || result === 'done') ? STAGES[stage](version) : RESULTS[result]}
      </p>
      <div className="flex gap-2">
        <Button size="sm" onClick={check}>
          Check now
        </Button>
        {version && stage === 'by-hand' && (
          <Button size="sm" variant="primary" onClick={downloadByHand}>
            Download
          </Button>
        )}
        {version && stage === 'ready' && stopped && (
          <Button size="sm" variant="primary" onClick={restart}>
            Restart
          </Button>
        )}
      </div>
    </div>
  )
}
