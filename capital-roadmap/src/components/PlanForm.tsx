import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { comparePaths, type Arrival } from '../domain/compare'
import { addDays, mediumDate } from '../domain/dates'
import { planToday } from '../domain/dayPlan'
import { DEFAULT_SETTINGS } from '../domain/defaults'
import { buildLedger, currentSession } from '../domain/ledger'
import { MAX_LEVELS, MICRO, applySettings, insertLevel, sharedReinvestPct, targetsFor, withReinvestPct, withdrawalPct } from '../domain/levels'
import { cents } from '../domain/money'
import type { ISODate, LevelConfig, PlanStart, Settings, Workspace } from '../domain/types'
import { validateSettings } from '../domain/validation'
import { percent, plural, shareOf, usd, usdRound } from '../lib/format'
import { useAccount } from '../state/account'
import { NumberField } from './NumberField'
import { UnitField } from './UnitField'
import { Amount, Button, Dialog, Field, IconButton } from './ui'

/** Opens the plan for editing wherever it is shown. */
export function EditPlanButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Pencil size={15} aria-hidden /> Edit plan
      </Button>
      {open && (
        <Dialog title="Edit your plan" wide onClose={() => setOpen(false)}>
          <PlanForm onDone={() => setOpen(false)} />
        </Dialog>
      )}
    </>
  )
}

/**
 * Everything the plan is calculated from, with what it gives before saving. `onDone` makes it a
 * dialog: it closes on save and leaves out the settings that only affect weekly and monthly sums.
 */
export function PlanForm({ onDone }: { onDone?: () => void }) {
  const { workspace, ledger, session, today, calendarDay, updateSettings } = useAccount()
  const [draft, setDraft] = useState<Settings>(workspace.settings)
  const [base, setBase] = useState(workspace.settings)
  const [saved, setSaved] = useState(false)
  // Settings were replaced elsewhere (restore, reset, another tab): start over from them.
  if (base !== workspace.settings) {
    setBase(workspace.settings)
    setDraft(workspace.settings)
  }
  const errors = validateSettings(draft)
  const { planStart } = workspace.settings
  const now: PlanStart = { date: session.day ? addDays(today, 1) : today, balance: ledger.balance }
  const same = (a: PlanStart | null, b: PlanStart | null) => a?.date === b?.date && a?.balance === b?.balance
  // Restarting the plan only means something once there are results.
  const startOptions: { value: PlanStart | null; label: string }[] = [
    { value: null, label: 'From the first day' },
    ...(planStart && !same(planStart, now)
      ? [{ value: planStart, label: `From ${mediumDate(planStart.date)}, with ${usd(planStart.balance)}` }]
      : []),
    ...(ledger.days.length && now.balance > 0
      ? [{ value: now, label: `From now on, with the ${usd(now.balance)} I have` }]
      : []),
  ]
  const shared = sharedReinvestPct(draft.levels)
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
  const field = (key: Exclude<keyof Settings, 'levels' | 'startDate' | 'planStart' | 'compound'>) => ({
    value: draft[key],
    onChange: (value: number) => set({ [key]: value }),
    error: errors[key],
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (Object.keys(errors).length) return
    updateSettings(draft)
    setSaved(true)
    onDone?.()
  }

  return (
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
          <NumberField
            label="Reinvested, all levels"
            suffix="%"
            value={shared ?? Number.NaN}
            onChange={(reinvestPct) => set({ levels: withReinvestPct(draft.levels, reinvestPct) })}
            hint={shared === null ? 'Different in each level' : 'Sets every level at once'}
          />
          <NumberField label="Daily loss multiplier" suffix="×" {...field('lossMultiplier')} />
          <NumberField label="Trading days a week" suffix="days" {...field('tradingDaysPerWeek')} />
          {!onDone && (
            <>
              <NumberField label="Trading days a month" suffix="days" {...field('tradingDaysPerMonth')} />
              <NumberField label="Trading days a year" suffix="days" {...field('tradingDaysPerYear')} />
            </>
          )}
          <NumberField label="Final goal" prefix="$" {...field('finalGoal')} />
        </div>
        {startOptions.length > 1 && (
          <label className="mt-4 block sm:max-w-md">
            <span className="mb-1.5 block text-sm font-medium text-muted">Measure my results against the plan</span>
            <select
              className="control"
              value={startOptions.findIndex((item) => same(item.value, draft.planStart))}
              onChange={(event) => set({ planStart: startOptions[Number(event.target.value)]!.value })}
            >
              {startOptions.map((item, index) => (
                <option key={index} value={index}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        )}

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
                  <NumberField
                    label="Reinvested"
                    suffix="%"
                    value={level.reinvestPct}
                    onChange={(reinvestPct) => setLevel(index, { reinvestPct })}
                    error={errors[`levels.${index}.reinvestPct`]}
                    hint={Number.isFinite(level.reinvestPct) ? `You withdraw ${percent(withdrawalPct(level))}` : undefined}
                  />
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
          Percentages beside amounts are of each level's threshold. Saving recalculates targets, levels and limits for all recorded days. Recorded results and
          withdrawals never change.
          {' '}The max loss is the reinvestment times the multiplier, so reinvesting more raises it too
          {draft.levels.some((level) => level.reinvestPct === 0) && ', and reinvesting 0% makes it $0'}.
        </p>
        <PlanPreview
          current={workspace}
          next={dirty && Object.keys(errors).length === 0 ? applySettings(workspace, draft) : null}
          calendarDay={calendarDay}
        />
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={!dirty || Object.keys(errors).length > 0}>
            {onDone ? 'Save plan' : 'Save settings'}
          </Button>
          <Button disabled={!dirty && !onDone} onClick={onDone ?? (() => setDraft(workspace.settings))}>
            {onDone ? 'Cancel' : 'Discard changes'}
          </Button>
          <Button variant="ghost" onClick={() => set({ ...structuredClone(DEFAULT_SETTINGS), startDate: draft.startDate, planStart: draft.planStart, compound: draft.compound })}>
            <RotateCcw size={15} aria-hidden /> Load defaults
          </Button>
          <span role="status" className="text-sm text-up">
            {saved && !dirty ? 'Settings saved' : ''}
          </span>
        </div>
      </form>
  )
}

/** What a set of settings gives, in the figures the overview leads with. */
function outcome(workspace: Workspace, calendarDay: ISODate) {
  const ledger = buildLedger(workspace)
  const today = planToday(workspace.settings, calendarDay)
  const { targets } = currentSession(ledger, today)
  const { levels, end } = comparePaths(ledger, today)
  const when = (arrival: Arrival) =>
    arrival.kind === 'start' ? 'From the start' : arrival.kind === 'never' ? 'Not in 2027' : mediumDate(arrival.date)
  const share = (value: number) => `${usd(value)} (${shareOf(value, ledger.balance)})`
  return [
    ['Daily target now', share(targets.grossProfit)],
    ['Daily max loss now', share(-targets.maxLoss)],
    [`Plan reaches ${levels[0]!.name}`, `${when(levels[0]!.plan)}, ${usd(levels[0]!.amount)}`],
    ['Plan reaches the goal', `${when(levels.at(-1)!.plan)}, ${usd(levels.at(-1)!.amount)}`],
    ['Taken out by the end of 2027', end.plan ? usdRound(end.plan.takenOut) : '—'],
    ['Left in the account then', end.plan ? usdRound(end.plan.balance) : '—'],
  ] as const
}

/** The plan as saved and, while editing, as it would become. */
function PlanPreview({
  current,
  next,
  calendarDay,
}: {
  current: Workspace
  next: Workspace | null
  calendarDay: ISODate
}) {
  const before = useMemo(() => outcome(current, calendarDay), [current, calendarDay])
  const after = next && outcome(next, calendarDay)
  return (
    <section aria-label="What this plan gives" aria-live="polite" className="mt-6 rounded-md border border-dashed border-line-strong px-4 py-4 sm:px-5">
      <h3 className="text-sm font-semibold">{after ? 'With your changes' : 'What this plan gives'}</h3>
      <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {(after ?? before).map(([label, value], index) => (
          <div key={index}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-semibold">{value}</dd>
            {after && before[index]![1] !== value && (
              <dd className="text-[13px] text-faint">Before: {before[index]![1]}</dd>
            )}
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[13px] text-faint">If every target is met: theoretical, not guaranteed.</p>
    </section>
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
