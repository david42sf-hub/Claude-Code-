import { Component, useState, type ErrorInfo, type ReactNode } from 'react'
import { RecordDialogProvider } from './components/RecordDialog'
import { Shell } from './components/Shell'
import { Button, ConfirmDialog, Notice } from './components/ui'
import type { AccountRepository } from './data/repository'
import { emptyWorkspace } from './domain/defaults'
import type { Workspace } from './domain/types'
import { saveFile } from './lib/saveFile'
import { Analytics } from './pages/Analytics'
import { Compound } from './pages/Compound'
import { Daily } from './pages/Daily'
import { Overview } from './pages/Overview'
import { PeriodPage } from './pages/PeriodPage'
import { Preferences } from './pages/Preferences'
import { Projections, type ProjectionDraft } from './pages/Projections'
import { PropFirms } from './pages/PropFirms'
import { Roadmap } from './pages/Roadmap'
import { AccountProvider, type CorruptData } from './state/account'
import { useRoute } from './state/useRoute'

function FullPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-4 px-5 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
    </main>
  )
}

function Recovery({
  data,
  recover,
}: {
  data: CorruptData
  recover: (workspace: Workspace) => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <FullPage title="Your saved data could not be read">
      <p className="text-muted">
        Nothing has been deleted. Download the stored data first, then start with an empty account
        and restore a backup from Settings.
      </p>
      <Notice tone="down">{data.errors.slice(0, 5).join(' ')}</Notice>
      {error && <Notice tone="down">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={async () => setError(await saveFile('capital-roadmap-unreadable-data.json', data.raw))}
        >
          Download stored data
        </Button>
        <Button variant="danger" onClick={() => setConfirming(true)}>
          Start with an empty account
        </Button>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Replace the unreadable data?"
          confirmLabel="Start empty"
          onConfirm={() => recover(emptyWorkspace())}
          onClose={() => setConfirming(false)}
        >
          The stored data is overwritten. Download it first if you may need it.
        </ConfirmDialog>
      )}
    </FullPage>
  )
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <FullPage title="Something went wrong on this screen">
        <p className="text-muted">Your saved data is not affected. Reload to continue.</p>
        <div>
          <Button variant="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      </FullPage>
    )
  }
}

function Pages() {
  const route = useRoute()
  // Kept here so the calculator remembers its inputs while you move around.
  const [projection, setProjection] = useState<ProjectionDraft>({})
  const page = {
    overview: () => <Overview />,
    roadmap: () => <Roadmap />,
    daily: () => <Daily />,
    weekly: () => <PeriodPage key="week" kind="week" />,
    monthly: () => <PeriodPage key="month" kind="month" />,
    analytics: () => <Analytics />,
    projections: () => <Projections draft={projection} onChange={setProjection} />,
    compound: () => <Compound />,
    propfirms: () => <PropFirms />,
    preferences: () => <Preferences />,
  }[route]
  return <Shell route={route}>{page()}</Shell>
}

export function App({ repository }: { repository: AccountRepository }) {
  return (
    <ErrorBoundary>
      <AccountProvider
        repository={repository}
        renderLoading={() => (
          <p role="status" className="grid min-h-dvh place-content-center text-muted">
            Loading your account
          </p>
        )}
        renderFailed={(message, retry) => (
          <FullPage title="Your account could not be loaded">
            <p className="text-muted">
              {message} Editing is paused so nothing already saved can be overwritten.
            </p>
            <div>
              <Button variant="primary" onClick={retry}>
                Try again
              </Button>
            </div>
          </FullPage>
        )}
        renderCorrupt={(data, recover) => <Recovery data={data} recover={recover} />}
      >
        <RecordDialogProvider>
          <Pages />
        </RecordDialogProvider>
      </AccountProvider>
    </ErrorBoundary>
  )
}
