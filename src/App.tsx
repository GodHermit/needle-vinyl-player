import { PageFooter } from './components/page-footer'
import { PageHeader } from './components/page-header'
import { TestPage } from './components/test-page'
import { TooltipProvider } from './components/ui'

/** Bootstrap `.container`: 540/720/960/1140/1320px at 576/768/992/1200/1400px. */
const container =
  'mx-auto w-full px-3 min-[576px]:max-w-[540px] min-[768px]:max-w-[720px] min-[992px]:max-w-[960px] min-[1200px]:max-w-[1140px] min-[1400px]:max-w-[1320px]'

export default function App() {
  return (
    <TooltipProvider delayDuration={300}>
      <div className={`${container} pt-12`}>
        <PageHeader />
        <main>
          <TestPage />
        </main>
        <PageFooter />
      </div>
    </TooltipProvider>
  )
}
