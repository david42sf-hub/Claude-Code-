import { Download, FileUp, Plus, RotateCcw, Trash2, Upload } from 'lucide-react'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { UnitField } from '../components/UnitField'
import { NumberField } from '../components/NumberField'
import {
  Amount,
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  Field,
  IconButton,
  Notice,
  PageHeader,
} from '../components/ui'
import { parseBackup, serializeBackup } from '../data/backup'
import { exportCsv, parseCsv, type SlashDateOrder } from '../data/csv'
import { longDate } from '../domain/dates'
import { DEFAULT_SETTINGS } from '../domain/defaults'
import { MAX_LEVELS, MICRO, insertLevel, targetsFor } from '../domain/levels'
import { cents } from '../domain/money'
import type { LevelConfig, Settings, Workspace } from '../domain/types'
import { MAX_AMOUNT, validateSettings } from '../domain/validation'
import { changeOf, plural, shareOf, signedUsd, sizeOf, usd } from '../lib/format'
import { ReportButton } from '../components/ReportButton'
import { chooseLook, savedLook, type Look } from '../lib/look'
import { saveFile } from '../lib/saveFile'
import { useAccount } from '../state/account'

type Message = { tone: 'up' | 'down'; text: string } | null

export function Preferences() {
  return (
    <>
      <PageHeader title="Settings" description="Your trading system, account balance and saved data." />
      <TradingSystem />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <CurrentBalance />
        <ActiveLevel />
      </div>
      <Appearance />
      <DataManagement />
    </>
  )
}

function TradingSystem() {
  const { workspace, updateSettings } = useAccount()
  const [draft, setDraft] = useState<Settings>(workspace.settings)
  const [base, setBase] = useState(workspace.settings)
  const [saved, setSaved] = useState(false)
  // Settings were replaced elsewhere (restore, reset, another tab): start over from them.
  if (base !== workspace.settings) {
    setBase(workspace.settings)
    setDraft(workspace.settings)
  }
  const errors = validateSettings(draft)
  const earlier = draft.startDate
    ? workspace.records.filter((record) => record.date < draft.startDate!).length
    : 0
  const dirty = JSON.stringify(draft) !== JSON.stringify(workspace.settings)
  const set = (patch: Partial<Settings>) => {
    setSaved(false)
    setDraft({ ...draft, ...patch })
  }
  const setLevel = (index: number, patch: Partial<LevelConfig>) =>
    set({ levels: draft.levels.map((level, i) => (i === index ? { ...level, ...patch } : level)) })
  const field = (key: Exclude<keyof Settings, 'levels' | 'startDate' | 'compound'>) => ({
    value: draft[key],
    onChange: (value: number) => set({ [key]: value }),
    error: errors[key],
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (Object.keys(errors).length) return
    updateSettings(draft)
    setSaved(true)
  }

  return (
    <Card title="Trading system" subtitle="Targets and loss limits are calculated from these values">
      <form onSubmit={submit} noValidate>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Field
            label="Start date (optional)"
            error={errors.startDate}
            hint={earlier ? `${plural(earlier, 'earlier result')} not counted` : undefined}
          >
            {(props) => (
              <input
                {...props}
                type="date"
                value={draft.startDate ?? ''}
                onChange={(event) => set({ startDate: event.target.value || null })}
                className="control"
              />
            )}
          </Field>
          <NumberField label="Starting balance" prefix="$" {...field('startingBalance')} />
          <NumberField label="Profit per trade, per mini" prefix="$" {...field('profitPerTradePerMini')} hint={Number.isFinite(draft.profitPerTradePerMini) ? `One micro is a tenth: ${usd(cents(draft.profitPerTradePerMini * MICRO))}` : undefined} />
          <NumberField label="Withdrawal" suffix="%" {...field('withdrawalPct')} />
          <NumberField label="Daily loss multiplier" suffix="×" {...field('lossMultiplier')} />
          <NumberField label="Trading days a week" suffix="days" {...field('tradingDaysPerWeek')} />
          <NumberField label="Trading days a month" suffix="days" {...field('tradingDaysPerMonth')} />
          <NumberField label="Trading days a year" suffix="days" {...field('tradingDaysPerYear')} />
          <NumberField label="Final goal" prefix="$" {...field('finalGoal')} />
        </div>

        <h3 className="mt-8 mb-3 text-sm font-semibold">Levels</h3>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {draft.levels.map((level, index) => {
            const targets = targetsFor(level, draft)
            const known = Number.isFinite(targets.maxLoss)
            return (
              <fieldset key={level.id} className="relative min-w-0 rounded-md border bg-well p-4">
                <legend className="float-left mb-3 w-full text-sm font-semibold">
                  Level {index + 1}
                  {level.id < 0 && <span className="ml-2 font-normal text-up">New</span>}
                </legend>
                {draft.levels.length > 1 && (
                  <IconButton
                    className="absolute top-2 right-2"
                    label={`Remove Level ${index + 1}`}
                    onClick={() => set({ levels: draft.levels.filter((_, i) => i !== index) })}
                  >
                    <Trash2 size={15} />
                  </IconButton>
                )}
                <div className="clear-both grid gap-3">
                  <NumberField
                    label="Account threshold"
                    prefix="$"
                    value={level.threshold}
                    onChange={(threshold) => setLevel(index, { threshold })}
                    error={errors[`levels.${index}.threshold`]}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <NumberField
                      label="Trades a day"
                      value={level.tradesPerDay}
                      onChange={(tradesPerDay) => setLevel(index, { tradesPerDay })}
                      error={errors[`levels.${index}.tradesPerDay`]}
                    />
                    <NumberField
                      label={level.unit === 'micro' ? 'Micros' : 'Minis'}
                      value={level.minis}
                      onChange={(minis) => setLevel(index, { minis })}
                      error={errors[`levels.${index}.minis`]}
                    />
                  </div>
                  <UnitField value={level.unit} onChange={(unit) => setLevel(index, { unit })} />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-3 text-sm">
                  {[
                    ['Gross profit', targets.grossProfit],
                    ['Withdrawal', targets.withdrawal],
                    ['Reinvestment', targets.reinvestment],
                    ['Max loss', -targets.maxLoss],
                  ].map(([label, value]) => (
                    <div key={label as string}>
                      <dt className="text-faint">{label}</dt>
                      <dd className="font-medium tabular-nums">
                        {known ? (
                          <Amount pct={shareOf(value as number, level.threshold)}>{usd(value as number)}</Amount>
                        ) : (
                          '—'
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </fieldset>
            )
          })}
        </div>
        <AddLevel levels={draft.levels} finalGoal={draft.finalGoal} onAdd={(levels) => set({ levels })} />

        <p className="mt-4 text-sm text-faint">
          Percentages are of each level's threshold. Saving recalculates targets, levels and limits for all recorded days. Recorded results and
          withdrawals never change.
          {draft.withdrawalPct === 100 &&
            ' Withdrawing 100% leaves no reinvestment, so the daily loss limit becomes $0.'}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={!dirty || Object.keys(errors).length > 0}>
            Save settings
          </Button>
          <Button disabled={!dirty} onClick={() => setDraft(workspace.settings)}>
            Discard changes
          </Button>
          <Button variant="ghost" onClick={() => set({ ...structuredClone(DEFAULT_SETTINGS), startDate: draft.startDate, compound: draft.compound })}>
            <RotateCcw size={15} aria-hidden /> Load defaults
          </Button>
          <span role="status" className="text-sm text-up">
            {saved && !dirty ? 'Settings saved' : ''}
          </span>
        </div>
      </form>
    </Card>
  )
}

/** Goes in its place by balance, so a new level can sit below, between or above the others. */
function AddLevel({ levels, finalGoal, onAdd }: {
  levels: LevelConfig[]
  finalGoal: number
  onAdd: (levels: LevelConfig[]) => void
}) {
  const [threshold, setThreshold] = useState(Number.NaN)
  const [touched, setTouched] = useState(false)
  if (levels.length >= MAX_LEVELS)
    return <p className="mt-4 text-sm text-faint">You have {MAX_LEVELS} levels, the maximum.</p>
  const error = !(threshold > 0)
    ? 'Enter the balance that starts the level.'
    : levels.some((level) => level.threshold === threshold)
      ? 'Another level already starts there.'
      : threshold >= finalGoal
        ? `Must be below your final goal of ${usd(finalGoal)}. Raise the goal first.`
        : null
  const add = () => {
    setTouched(true)
    if (error) return
    onAdd(insertLevel(levels, threshold))
    setThreshold(Number.NaN)
    setTouched(false)
  }
  return (
    <div
      className="mt-4 flex flex-wrap items-start gap-3"
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        add()
      }}
    >
      <div className="w-full sm:w-72">
        <NumberField
          label="New level, from a balance of"
          prefix="$"
          value={threshold}
          onChange={setThreshold}
          error={touched ? error : null}
          hint="It copies the level below it. Adjust it, then save."
        />
      </div>
      <Button className="sm:mt-[27px]" onClick={add}>
        <Plus size={15} aria-hidden /> Add level
      </Button>
    </div>
  )
}

function CurrentBalance() {
  const { ledger, workspace, setCurrentBalance, deleteAdjustment } = useAccount()
  const [value, setValue] = useState(ledger.balance)
  const [base, setBase] = useState(ledger.balance)
  if (base !== ledger.balance) {
    setBase(ledger.balance)
    setValue(ledger.balance)
  }
  const isValid = Number.isFinite(value) && value > 0 && value <= MAX_AMOUNT
  const difference = isValid ? cents(value - ledger.balance) : 0

  return (
    <Card
      title="Current balance"
      subtitle="Match your broker after a deposit, fees or a correction"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (isValid) setCurrentBalance(value)
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <div className="min-w-40 flex-1">
          <NumberField label="Account balance" prefix="$" value={value} onChange={setValue} />
        </div>
        <Button type="submit" disabled={difference === 0}>
          Update balance
        </Button>
      </form>
      <p className={`mt-2 text-sm ${isValid ? 'text-faint' : 'text-down'}`}>
        {!isValid
          ? 'Enter an amount above zero.'
          : ledger.timeline.length === 0
            ? 'Nothing is recorded yet, so this sets your starting balance.'
          : difference === 0
            ? 'The difference is saved as an adjustment. It is not profit, loss or a withdrawal.'
            : `Adds an adjustment of ${signedUsd(difference)} (${changeOf(difference, ledger.balance)}), kept out of your profit figures.`}
      </p>
      {workspace.adjustments.length > 0 && (
        <ul className="mt-4 border-t">
          {workspace.adjustments.toReversed().map((item) => (
            <li key={item.id} className="flex items-center gap-3 border-b py-1.5 text-sm last:border-0">
              <span className="flex-1 text-muted">{longDate(item.date)}</span>
              <span className="font-medium tabular-nums">{signedUsd(item.amount)}</span>
              <IconButton
                label={`Delete adjustment of ${signedUsd(item.amount)}`}
                onClick={() => deleteAdjustment(item.id)}
              >
                <Trash2 size={15} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function ActiveLevel() {
  const { session, workspace, setManualLevel } = useAccount()
  const last = workspace.levelOverrides.at(-1)
  const chosen = last?.levelId ?? null
  return (
    <Card title="Active level" subtitle="Automatic unless you choose one">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-muted">Level in use</span>
        <select
          className="control"
          value={chosen ?? 'auto'}
          onChange={(event) =>
            setManualLevel(event.target.value === 'auto' ? null : Number(event.target.value))
          }
        >
          <option value="auto">Automatic, by account capital</option>
          {workspace.settings.levels.map((level) => (
            <option key={level.id} value={level.id}>
              Level {level.id}: {plural(level.tradesPerDay, 'trade')}, {sizeOf(level)}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 text-sm text-faint">
        {last && last.from > session.date
          ? `Applies from ${longDate(last.from)}, because today's result is already recorded.`
          : 'Automatic moves up when capital crosses a threshold and never down after losses. A choice here applies from today on; past days keep their level.'}
      </p>
    </Card>
  )
}

const LOOKS: { value: Look; label: string }[] = [
  { value: 'glass', label: 'Glass' },
  { value: 'solid', label: 'Solid' },
]

function Appearance() {
  const [look, setLook] = useState(savedLook)
  return (
    <Card title="Appearance" subtitle="Saved in this browser only">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Theme</legend>
        {LOOKS.map(({ value, label }) => (
          <label
            key={value}
            className={`inline-flex h-11 cursor-pointer items-center gap-2.5 rounded-md border px-4 text-sm font-medium sm:h-10 ${look === value ? 'border-up-mark/70 bg-raised text-ink' : 'border-line-strong text-muted hover:text-ink'}`}
          >
            <input
              type="radio"
              name="look"
              value={value}
              checked={look === value}
              onChange={() => {
                chooseLook(value)
                setLook(value)
              }}
              className="accent-up"
            />
            {label}
          </label>
        ))}
      </fieldset>
    </Card>
  )
}

function FileButton({
  accept,
  onText,
  disabled,
  children,
}: {
  accept: string
  onText: (text: string, name: string) => void
  disabled?: boolean
  children: ReactNode
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button disabled={disabled} onClick={() => input.current?.click()}>
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onText(await file.text(), file.name)
        }}
      />
    </>
  )
}

function DataManagement() {
  const account = useAccount()
  const { ledger, workspace, calendarDay: today, isDemo } = account
  const [message, setMessage] = useState<Message>(null)
  const [csv, setCsv] = useState<{ text: string; name: string } | null>(null)
  const [restore, setRestore] = useState<Workspace | null>(null)
  const [confirm, setConfirm] = useState<'reset' | 'demo' | null>(null)
  const prefix = isDemo ? 'DEMO-capital-roadmap' : 'capital-roadmap'

  const save = async (name: string, text: string) => {
    const error = await saveFile(name, text)
    setMessage(error ? { tone: 'down', text: error } : null)
  }

  const actions: { title: string; text: string; buttons: ReactNode }[] = [
    {
      title: 'Printable report (PDF)',
      text: 'Everything in the app on paper: balance, milestone dates, daily, weekly and monthly results, settings, prop firms and the Compound table.',
      buttons: <ReportButton />,
    },
    {
      title: 'Daily results (CSV)',
      text: 'One row per day, for spreadsheets. Import needs the columns date and gross_pnl; withdrawal and note are optional.',
      buttons: (
        <>
          <Button
            disabled={ledger.days.length === 0}
            onClick={() => save(`${prefix}-${today}.csv`, exportCsv(ledger))}
          >
            <Download size={15} aria-hidden /> Export CSV
          </Button>
          <FileButton accept=".csv,text/csv" disabled={isDemo} onText={(text, name) => setCsv({ text, name })}>
            <FileUp size={15} aria-hidden /> Import CSV
          </FileButton>
        </>
      ),
    },
    {
      title: 'Full backup',
      text: 'Everything: results, settings, adjustments, level choices and prop firms. Restoring replaces all of it.',
      buttons: (
        <>
          <Button onClick={() => save(`${prefix}-backup-${today}.json`, serializeBackup(workspace, isDemo))}>
            <Download size={15} aria-hidden /> Download backup
          </Button>
          <FileButton
            accept=".json,application/json"
            disabled={isDemo}
            onText={(text) => {
              const parsed = parseBackup(text)
              if (!parsed.ok)
                setMessage({ tone: 'down', text: `Not restored. ${parsed.errors.slice(0, 3).join(' ')}` })
              else if (parsed.value.demo)
                setMessage({
                  tone: 'down',
                  text: 'Not restored. This backup contains demo data, which cannot replace your real account.',
                })
              else setRestore(parsed.value.workspace)
            }}
          >
            <Upload size={15} aria-hidden /> Restore backup
          </FileButton>
        </>
      ),
    },
    {
      title: 'Demo data',
      text: isDemo
        ? 'You are viewing fictitious data. Remove it to return to your own account.'
        : 'Explore the app with fictitious results, kept apart from your account.',
      buttons: isDemo ? (
        <Button onClick={() => setConfirm('demo')}>Remove demo data</Button>
      ) : (
        <Button onClick={account.loadDemo}>Load demo data</Button>
      ),
    },
    ...(isDemo
      ? []
      : [
          {
            title: 'Start over',
            text: 'Deletes every result, adjustment, setting and prop firm record. Download a backup first.',
            buttons: (
              <Button variant="danger" onClick={() => setConfirm('reset')}>
                Clear account
              </Button>
            ),
          },
        ]),
  ]

  return (
    <Card title="Data" subtitle={isDemo ? 'Import and restore are off while the demo is open' : undefined}>
      {message && (
        <div className="mb-4" role="status">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      <ul>
        {actions.map((action) => (
          <li
            key={action.title}
            className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b py-4 first:pt-0 last:border-0 last:pb-0"
          >
            <div className="max-w-xl min-w-60 flex-1">
              <h3 className="font-medium">{action.title}</h3>
              <p className="text-sm text-muted">{action.text}</p>
            </div>
            <div className="flex flex-wrap gap-2">{action.buttons}</div>
          </li>
        ))}
      </ul>

      {csv && (
        <CsvDialog
          text={csv.text}
          name={csv.name}
          onClose={() => setCsv(null)}
          onDone={(text) => setMessage({ tone: 'up', text })}
        />
      )}
      {restore && (
        <ConfirmDialog
          title="Restore this backup?"
          confirmLabel="Replace my account"
          onConfirm={() => {
            account.replaceWorkspace(restore)
            setMessage({ tone: 'up', text: `Backup restored: ${plural(restore.records.length, 'day')}.` })
          }}
          onClose={() => setRestore(null)}
        >
          It contains {plural(restore.records.length, 'recorded day')} and replaces the{' '}
          {plural(workspace.records.length, 'day')}, settings and prop firms you have now.
        </ConfirmDialog>
      )}
      {confirm === 'reset' && (
        <ConfirmDialog
          title="Clear this account?"
          confirmLabel="Clear account"
          onConfirm={() => {
            account.resetAccount()
            setMessage({ tone: 'up', text: 'Account cleared. Settings are back to their defaults.' })
          }}
          onClose={() => setConfirm(null)}
        >
          {plural(workspace.records.length, 'recorded day')}, your adjustments, settings and prop firm
          records are deleted. This cannot be undone without a backup.
        </ConfirmDialog>
      )}
      {confirm === 'demo' && (
        <ConfirmDialog
          title="Remove demo data?"
          confirmLabel="Remove demo data"
          onConfirm={account.removeDemo}
          onClose={() => setConfirm(null)}
        >
          The demo and any changes you made in it are deleted. You return to your own account.
        </ConfirmDialog>
      )}
    </Card>
  )
}

function CsvDialog({
  text,
  name,
  onClose,
  onDone,
}: {
  text: string
  name: string
  onClose: () => void
  onDone: (message: string) => void
}) {
  const { ledger, calendarDay: today, importRecords } = useAccount()
  const [order, setOrder] = useState<SlashDateOrder>('mdy')
  const [overwrite, setOverwrite] = useState(false)
  const parsed = parseCsv(text, today, order)
  const existing = parsed.records.filter((record) => ledger.byDate.has(record.date)).length
  const count = overwrite ? parsed.records.length : parsed.records.length - existing

  return (
    <Dialog title="Import CSV" onClose={onClose}>
      <div className="grid gap-4 text-sm">
        <p className="truncate text-muted">{name}</p>
        {parsed.hasSlashDates && (
          <label className="block">
            <span className="mb-1.5 block font-medium text-muted">Date format in this file</span>
            <select
              className="control"
              value={order}
              onChange={(event) => setOrder(event.target.value as SlashDateOrder)}
            >
              <option value="mdy">Month/day/year</option>
              <option value="dmy">Day/month/year</option>
            </select>
          </label>
        )}
        <p className="text-base">
          {plural(parsed.records.length, 'valid day')} found
          {parsed.errors.length > 0 && `, ${plural(parsed.errors.length, 'row')} skipped`}.
        </p>
        {parsed.errors.length > 0 && (
          <Notice tone="down">
            <ul className="grid max-h-40 gap-1 overflow-y-auto">
              {parsed.errors.map((error) => (
                <li key={error.line}>
                  Line {error.line}: {error.message}
                </li>
              ))}
            </ul>
          </Notice>
        )}
        {parsed.warnings.map((warning) => (
          <Notice key={warning} tone="warn">
            {warning}
          </Notice>
        ))}
        {existing > 0 && (
          <fieldset className="grid gap-1">
            <legend className="mb-1 font-medium text-muted">
              {plural(existing, 'day')} already {existing === 1 ? 'has' : 'have'} a result
            </legend>
            {[
              { value: false, label: 'Keep my existing results' },
              { value: true, label: 'Replace them with the file' },
            ].map((option) => (
              <label key={option.label} className="flex min-h-9 cursor-pointer items-center gap-2.5">
                <input
                  type="radio"
                  name="duplicates"
                  checked={overwrite === option.value}
                  onChange={() => setOverwrite(option.value)}
                  className="size-4 accent-up-mark"
                />
                {option.label}
              </label>
            ))}
          </fieldset>
        )}
        <div className="mt-1 flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={count === 0}
            onClick={() => {
              importRecords(parsed.records, overwrite)
              onDone(`${plural(count, 'day')} imported.`)
              onClose()
            }}
          >
            Import {plural(count, 'day')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
