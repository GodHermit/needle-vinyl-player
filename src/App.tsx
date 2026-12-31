import { AppUpdateNotice } from './components/app-update'
import { BasicMode } from './components/basic-mode'
import { Details } from './components/details'
import { HowItWorks } from './components/how-it-works'
import { Outputs } from './components/outputs'
import { PageActions } from './components/page-actions'
import { PageFooter } from './components/page-footer'
import { PageHeader } from './components/page-header'
import { PlayerPanel } from './components/player-panel'
import { Kbd } from './components/ui'
import { TitleBar } from './components/title-bar'
import { UpdateNotice } from './components/update-notice'
import { useSpaceKey } from './components/use-space-key'
import { DESKTOP } from './platform'

/** Bootstrap `.container`, without its widest steps: 540/720/960/1040px. */
const container =
  'mx-auto w-full px-3 min-[576px]:max-w-[540px] min-[768px]:max-w-[720px] min-[992px]:max-w-[960px] min-[1200px]:max-w-[1040px]'

export default function App() {
  useSpaceKey()
  return (
    <>
      {DESKTOP && <TitleBar />}
      <div className={`${container} relative pt-16 sm:pt-12`}>
        <PageActions className="absolute top-3 right-3" />
        <PageHeader />
        <main>
          <BasicMode className="mb-2" />
          <PlayerPanel className="mt-6" />
          <p className="mt-2 text-sm text-muted pointer-coarse:hidden">
            <Kbd>Space</Kbd> or the play/pause key plays and stops
          </p>
          <Outputs className="mt-6" />
          <Details className="mt-8" />
          <HowItWorks className="mt-12" />
        </main>
        <PageFooter />
        {DESKTOP ? <AppUpdateNotice /> : <UpdateNotice />}
      </div>
    </>
  )
}
