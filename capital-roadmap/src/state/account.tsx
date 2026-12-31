import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { AccountRepository, Slot } from '../data/repository'
import { addDays, today as readToday } from '../domain/dates'
import { planToday } from '../domain/dayPlan'
import { emptyWorkspace } from '../domain/defaults'
import { createDemoWorkspace } from '../domain/demo'
import { buildLedger, currentSession, type Ledger, type Session } from '../domain/ledger'
import { applySettings } from '../domain/levels'
import { cents } from '../domain/money'
import type { DailyRecord, ISODate, PropFirms, Settings, Workspace } from '../domain/types'

export interface Account {
  workspace: Workspace
  ledger: Ledger
  session: Session
  /** The day the plan is on: later than the calendar day while the plan has not started. */
  today: ISODate
  calendarDay: ISODate
  isDemo: boolean
  /** Set when the last change could not be written to storage. */
  saveError: string | null
  /** Adds a record, or replaces the one with the same id. */
  saveRecord(record: DailyRecord): void
  deleteRecord(id: string): void
  /** Upserts by date: imported rows replace existing days when `overwrite` is set. */
  importRecords(records: Omit<DailyRecord, 'id'>[], overwrite: boolean): void
  updateSettings(settings: Settings): void
  /** Records the difference as an adjustment, so P&L history stays intact. */
  setCurrentBalance(balance: number): void
  deleteAdjustment(id: string): void
  setManualLevel(levelId: number | null): void
  savePropFirms(propFirms: PropFirms): void
  replaceWorkspace(workspace: Workspace): void
  resetAccount(): void
  loadDemo(): void
  /** Deletes the demo data and returns to the real account. */
  removeDemo(): void
}

export interface CorruptData {
  slot: Slot
  raw: string
  errors: string[]
}

type Status =
  | { kind: 'loading' }
  /** Nothing could be read. Editing stays blocked so a save can't overwrite real data. */
  | { kind: 'failed'; message: string }
  | { kind: 'corrupt'; data: CorruptData }
  | { kind: 'ready'; slot: Slot; workspace: Workspace }

const AccountContext = createContext<Account | null>(null)

export function useAccount(): Account {
  const account = useContext(AccountContext)
  if (!account) throw new Error('useAccount must be used inside AccountProvider')
  return account
}

/** Current local date, refreshed so a tab left open rolls over at midnight. */
function useToday(): ISODate {
  const [date, setDate] = useState(() => readToday())
  useEffect(() => {
    const update = () => setDate(readToday())
    const timer = setInterval(update, 30_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return date
}

const newId = () => crypto.randomUUID()
const describe = (error: unknown) => (error instanceof Error ? error.message : String(error))

interface ProviderProps {
  repository: AccountRepository
  renderLoading: () => ReactNode
  renderFailed: (message: string, retry: () => void) => ReactNode
  renderCorrupt: (
    data: CorruptData,
    recover: (workspace: Workspace) => void,
  ) => ReactNode
  children: ReactNode
}

export function AccountProvider({
  repository,
  renderLoading,
  renderFailed,
  renderCorrupt,
  children,
}: ProviderProps) {
  const [status, setStatus] = useState<Status>({ kind: 'loading' })
  const [saveError, setSaveError] = useState<string | null>(null)
  const calendarDay = useToday()

  const reload = useCallback(async () => {
    try {
      const slot = await repository.loadActiveSlot()
      const result = await repository.load(slot)
      if (result.status === 'corrupt')
        setStatus({ kind: 'corrupt', data: { slot, raw: result.raw, errors: result.errors } })
      else if (result.status === 'ok')
        setStatus({ kind: 'ready', slot, workspace: result.workspace })
      else if (slot === 'demo') {
        // The demo was removed elsewhere: fall back to the real account.
        await repository.saveActiveSlot('live')
        await reload()
      } else setStatus({ kind: 'ready', slot, workspace: emptyWorkspace() })
    } catch (error) {
      // Data already on screen stays there if only a background refresh failed.
      setStatus((current) =>
        current.kind === 'ready' ? current : { kind: 'failed', message: describe(error) },
      )
    }
  }, [repository])

  useEffect(() => {
    void reload()
    return repository.subscribe(() => void reload())
  }, [reload, repository])

  // Writes run one after another, so an older save can never land on a newer one.
  const queue = useRef<Promise<void>>(Promise.resolve())
  const enqueue = useCallback((task: () => Promise<void>) => {
    queue.current = queue.current.then(async () => {
      try {
        await task()
        setSaveError(null)
      } catch (error) {
        setSaveError(`Your last change is not saved: ${describe(error)}`)
      }
    })
    return queue.current
  }, [])

  const slot = status.kind === 'ready' ? status.slot : 'live'
  const workspace = status.kind === 'ready' ? status.workspace : null

  const account = useMemo((): Account | null => {
    if (!workspace) return null
    const ledger = buildLedger(workspace)
    const today = planToday(workspace.settings, calendarDay)
    const session = currentSession(ledger, today)
    const commit = (next: Workspace) => {
      setStatus({ kind: 'ready', slot, workspace: next })
      void enqueue(() => repository.save(slot, next))
    }
    const sorted = (records: DailyRecord[]) =>
      records.toSorted((a, b) => a.date.localeCompare(b.date))

    return {
      workspace,
      ledger,
      session,
      today,
      calendarDay,
      isDemo: slot === 'demo',
      saveError,
      saveRecord(record) {
        const others = workspace.records.filter(
          (item) => item.id !== record.id && item.date !== record.date,
        )
        commit({ ...workspace, records: sorted([...others, record]) })
      },
      deleteRecord(id) {
        commit({ ...workspace, records: workspace.records.filter((item) => item.id !== id) })
      },
      importRecords(records, overwrite) {
        const byDate = new Map(workspace.records.map((record) => [record.date, record]))
        for (const record of records) {
          const existing = byDate.get(record.date)
          if (!existing || overwrite)
            byDate.set(record.date, { ...record, id: existing?.id ?? newId() })
        }
        commit({ ...workspace, records: sorted([...byDate.values()]) })
      },
      updateSettings(settings) {
        commit(applySettings(workspace, settings))
      },
      setCurrentBalance(balance) {
        const amount = cents(balance - ledger.balance)
        if (amount === 0) return
        // Before anything counts, this is the capital the account starts with.
        if (ledger.timeline.length === 0)
          return commit({ ...workspace, settings: { ...workspace.settings, startingBalance: cents(balance) } })
        const adjustment = { id: newId(), date: today, amount, note: 'Balance set manually' }
        commit({ ...workspace, adjustments: [...workspace.adjustments, adjustment] })
      },
      deleteAdjustment(id) {
        commit({
          ...workspace,
          adjustments: workspace.adjustments.filter((item) => item.id !== id),
        })
      },
      setManualLevel(levelId) {
        // A day already recorded keeps the level it was traded with.
        const from = session.day ? addDays(today, 1) : today
        const kept = workspace.levelOverrides.filter((item) => item.from < from)
        commit({ ...workspace, levelOverrides: [...kept, { from, levelId }] })
      },
      savePropFirms: (propFirms) => commit({ ...workspace, propFirms }),
      replaceWorkspace: commit,
      resetAccount: () => commit(emptyWorkspace()),
      loadDemo() {
        const demo = createDemoWorkspace(calendarDay)
        setStatus({ kind: 'ready', slot: 'demo', workspace: demo })
        void enqueue(async () => {
          await repository.save('demo', demo)
          await repository.saveActiveSlot('demo')
        })
      },
      removeDemo() {
        void enqueue(async () => {
          await repository.saveActiveSlot('live')
          await repository.remove('demo')
        }).then(reload)
      },
    }
  }, [workspace, slot, calendarDay, saveError, enqueue, repository, reload])

  if (status.kind === 'failed') {
    return renderFailed(status.message, () => {
      setStatus({ kind: 'loading' })
      void reload()
    })
  }
  if (status.kind === 'corrupt') {
    const { data } = status
    return renderCorrupt(data, (next) => {
      setStatus({ kind: 'ready', slot: data.slot, workspace: next })
      void enqueue(() => repository.save(data.slot, next))
    })
  }
  if (!account) return renderLoading()
  return <AccountContext value={account}>{children}</AccountContext>
}
