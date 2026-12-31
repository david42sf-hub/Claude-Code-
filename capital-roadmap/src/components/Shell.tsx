import {
  CalendarDays,
  CalendarRange,
  ChartNoAxesCombined,
  Gauge,
  Landmark,
  Layers,
  Menu,
  Pencil,
  Plus,
  Route as RouteIcon,
  Settings2,
  Sun,
  TrendingUp,
  TriangleAlert,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { changeOf, usd } from '../lib/format'
import { useAccount } from '../state/account'
import type { Route } from '../state/useRoute'
import { useRecordDialog } from './RecordDialog'
import { ReportButton } from './ReportButton'
import { Button, ConfirmDialog, IconButton, Notice } from './ui'

const NAV: { route: Route; label: string; icon: typeof Gauge }[] = [
  { route: 'overview', label: 'Overview', icon: Gauge },
  { route: 'roadmap', label: 'Capital Roadmap', icon: RouteIcon },
  { route: 'daily', label: 'Daily Performance', icon: Sun },
  { route: 'weekly', label: 'Weekly Performance', icon: CalendarRange },
  { route: 'monthly', label: 'Monthly Performance', icon: CalendarDays },
  { route: 'analytics', label: 'Analytics', icon: ChartNoAxesCombined },
  { route: 'projections', label: 'Projections', icon: TrendingUp },
  { route: 'compound', label: 'Compound', icon: Layers },
  { route: 'propfirms', label: 'Prop Firms', icon: Landmark },
  { route: 'preferences', label: 'Settings', icon: Settings2 },
]

function Brand() {
  return (
    <div className="flex items-center gap-3 px-2">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
        <path
          d="M2 21h6v-5h6v-5h6V5h4"
          fill="none"
          stroke="var(--color-up-mark)"
          strokeWidth="2.5"
        />
      </svg>
      <span className="leading-tight font-semibold">Trading Capital Roadmap</span>
    </div>
  )
}

function Navigation({ route, onNavigate }: { route: Route; onNavigate?: () => void }) {
  return (
    <nav aria-label="Sections">
      <ul className="grid gap-0.5">
        {NAV.map(({ route: target, label, icon: Icon }) => (
          <li key={target}>
            <a
              href={`#${target}`}
              onClick={onNavigate}
              aria-current={route === target ? 'page' : undefined}
              className={`flex h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors lg:h-10 ${route === target ? 'bg-raised text-ink [&_svg]:text-up' : 'text-muted hover:text-ink'}`}
            >
              <Icon size={17} strokeWidth={1.75} aria-hidden />
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const { isDemo, removeDemo, saveError, ledger, session } = useAccount()
  const openRecord = useRecordDialog()
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDemo, setConfirmDemo] = useState(false)
  const drawer = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])
  useEffect(() => {
    if (menuOpen) drawer.current?.showModal()
    else drawer.current?.close()
  }, [menuOpen])

  const recordLabel = session.day ? "Edit today's result" : 'Record result'
  const status = (
    <dl className="px-3 text-sm">
      <dt className="text-faint">{isDemo ? 'Demo balance' : 'Balance'}</dt>
      <dd className="font-semibold">
        {usd(ledger.balance)} <span className="font-normal text-muted">Level {session.level.id}</span>
        <span className="block font-normal text-muted">
          {changeOf(ledger.balance - ledger.startingBalance, ledger.startingBalance)} since the start
        </span>
      </dd>
    </dl>
  )

  return (
    <div className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main')?.focus()
        }}
        className="sr-only z-50 rounded-md bg-up px-4 py-2 font-medium text-page focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col gap-7 border-r pane-bar px-3 py-6 lg:flex">
        <Brand />
        <Navigation route={route} />
        <div className="mt-auto grid gap-4">
          {status}
          <Button variant="primary" onClick={() => openRecord()}>
            {session.day ? <Pencil size={15} aria-hidden /> : <Plus size={16} aria-hidden />}
            {recordLabel}
          </Button>
          <ReportButton />
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b pane-bar px-3 lg:hidden">
        <IconButton label="Open menu" onClick={() => setMenuOpen(true)} className="size-11">
          <Menu size={20} />
        </IconButton>
        <span className="min-w-0 flex-1 truncate font-semibold">
          {NAV.find((item) => item.route === route)?.label}
        </span>
        <Button variant="primary" onClick={() => openRecord()} aria-label={recordLabel} className="h-10 px-3">
          <Plus size={16} aria-hidden /> Result
        </Button>
      </header>

      <dialog
        ref={drawer}
        aria-label="Menu"
        onClose={() => setMenuOpen(false)}
        onClick={(event) => event.target === event.currentTarget && setMenuOpen(false)}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r pane-bar pane-over p-0 text-ink lg:hidden"
      >
        <div className="flex h-full flex-col gap-6 px-3 py-4">
          <div className="flex items-center justify-between">
            <Brand />
            <IconButton label="Close menu" onClick={() => setMenuOpen(false)} className="size-11">
              <X size={18} />
            </IconButton>
          </div>
          <Navigation route={route} onNavigate={() => setMenuOpen(false)} />
          <div className="mt-auto grid gap-4 pb-2">
            {status}
            <ReportButton />
          </div>
        </div>
      </dialog>

      <main id="main" tabIndex={-1} className="min-w-0 px-4 py-6 outline-none sm:px-8 sm:py-9">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5">
          {saveError && (
            <Notice tone="down" icon={<TriangleAlert size={17} />}>
              {saveError} Export a backup from Settings before closing this page.
            </Notice>
          )}
          {isDemo && (
            <Notice tone="warn" icon={<TriangleAlert size={17} />}>
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <p>
                  <strong className="font-semibold">DEMO DATA.</strong> Every figure here is
                  fictitious. Your real account is stored separately and is not affected.
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmDemo(true)}
                  className="-my-1 h-9 font-medium text-warn underline underline-offset-4"
                >
                  Remove demo data
                </button>
              </div>
            </Notice>
          )}
          {children}
        </div>
      </main>

      {confirmDemo && (
        <ConfirmDialog
          title="Remove demo data?"
          confirmLabel="Remove demo data"
          onConfirm={removeDemo}
          onClose={() => setConfirmDemo(false)}
        >
          The demo and any changes you made in it are deleted. You return to your own account.
        </ConfirmDialog>
      )}
    </div>
  )
}
