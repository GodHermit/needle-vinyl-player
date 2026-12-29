import { Controls } from './components/controls'
import { Levels } from './components/levels'
import { ListeningTime } from './components/listening-time'
import { PageFooter } from './components/page-footer'
import { PageHeader } from './components/page-header'
import { SignalPath } from './components/signal-path'
import { StatusLine } from './components/status-line'
import { useSpaceKey } from './components/use-space-key'

/** Bootstrap `.container`: 540/720/960/1140/1320px at 576/768/992/1200/1400px. */
const container =
  'mx-auto w-full px-3 min-[576px]:max-w-[540px] min-[768px]:max-w-[720px] min-[992px]:max-w-[960px] min-[1200px]:max-w-[1140px] min-[1400px]:max-w-[1320px]'

export default function App() {
  useSpaceKey()
  return (
    // The light of the lamp may reach past a narrow screen; it must not make the page scroll.
    <div className="overflow-x-clip">
      <div className={`${container} pt-12`}>
        <PageHeader />
        <main>
          <ListeningTime className="pt-6" />
          <StatusLine className="mt-4 mb-6" />
          <Controls />
          <Levels className="mt-12" />
          <SignalPath className="mt-5" />
        </main>
        <PageFooter />
      </div>
    </div>
  )
}
