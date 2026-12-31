import { useState } from 'react'
import { ChartCard } from '../components/charts/ChartCard'
import { COLORS, TrendChart } from '../components/charts/charts'
import { Amount, Card, DataTable, PageHeader, ProjectionBadge, Stat, type Column } from '../components/ui'
import {
  COMPOUND_2027,
  compoundDays,
  compoundTotals,
  groupCompound,
  type CompoundRow,
} from '../domain/compound'
import { longDate, mediumDate, monthName, shortDate, startOfMonth } from '../domain/dates'
import { cents } from '../domain/money'
import { changeOf, percent, plural, shareOf, usd } from '../lib/format'
import { useAccount } from '../state/account'

const PLAN = COMPOUND_2027
const DAYS = compoundDays(PLAN)
const TOTALS = compoundTotals(DAYS)
const VIEWS = {
  day: { label: 'Daily', rows: DAYS },
  week: { label: 'Weekly', rows: groupCompound(DAYS, 'week') },
  month: { label: 'Monthly', rows: groupCompound(DAYS, 'month') },
}
type View = keyof typeof VIEWS
const MONTHS = VIEWS.month.rows.map((row) => row.date)
const grown = (balance: number) => changeOf(balance - PLAN.startBalance, PLAN.startBalance)
const CHART_ROWS = [
  { x: PLAN.startDate, balance: PLAN.startBalance },
  ...DAYS.map((row) => ({ x: row.date, balance: row.balance })),
].map((row) => ({ ...row, balancePct: grown(row.balance) }))

const money = (value: number) => usd(cents(value))
/** Share of the balance the day, week or month opened with. */
const ofOpening = (row: CompoundRow, value: number) => (
  <Amount below pct={shareOf(value, row.balance - row.reinvested, 2)}>
    {money(value)}
  </Amount>
)
const amounts: Column<CompoundRow>[] = [
  { header: 'Earnings', cell: (row) => ofOpening(row, row.earnings) },
  { header: `Reinvested (${PLAN.reinvestPct}%)`, cell: (row) => ofOpening(row, row.reinvested) },
  { header: 'Cash out', cell: (row) => ofOpening(row, row.cashOut) },
  {
    header: 'Total reinvested',
    cell: (row) => (
      <Amount below pct={shareOf(row.accumulated, PLAN.startBalance)}>
        {money(row.accumulated)}
      </Amount>
    ),
  },
  { header: 'Balance', cell: (row) => (
      <Amount below pct={grown(row.balance)}>
        <span className="font-medium">{money(row.balance)}</span>
      </Amount>
    ),
  },
]
const columns: Record<View, Column<CompoundRow>[]> = {
  day: [
    { header: 'Date', cell: (row) => mediumDate(row.date) },
    { header: 'Day', cell: (row) => row.day },
    ...amounts,
  ],
  week: [{ header: 'Week ending', cell: (row) => mediumDate(row.date) }, ...amounts],
  month: [{ header: 'Month', cell: (row) => monthName(row.date) }, ...amounts],
}

export function Compound() {
  const { workspace, today } = useAccount()
  const { levels, finalGoal } = workspace.settings
  const [view, setView] = useState<View>('day')
  const [month, setMonth] = useState(() =>
    MONTHS.includes(startOfMonth(today)) ? startOfMonth(today) : MONTHS[0]!,
  )
  const all = VIEWS[view].rows
  const rows =
    view === 'day' && month !== 'all' ? all.filter((row) => startOfMonth(row.date) === month) : all
  const milestones = [...levels.map((level) => level.threshold), finalGoal].filter(
    (amount) => amount > PLAN.startBalance,
  )

  return (
    <>
      <PageHeader
        title="Compound"
        description={`${usd(PLAN.startBalance)} growing ${percent(PLAN.dailyPct)} every trading day of 2027, with ${percent(PLAN.reinvestPct)} reinvested and ${percent(100 - PLAN.reinvestPct)} cashed out. It assumes no losing days and is separate from your account.`}
      >
        <ProjectionBadge />
      </PageHeader>

      <Card projection>
        <dl className="grid gap-x-6 gap-y-6 min-[440px]:grid-cols-2 lg:grid-cols-4">
          <Stat
            size="lg"
            label="Final balance"
            value={usd(DAYS.at(-1)!.balance)}
            hint={`${grown(DAYS.at(-1)!.balance)} by ${mediumDate(DAYS.at(-1)!.date)}`}
          />
          <Stat size="lg" label="Total earnings" value={usd(TOTALS.earnings)} hint={`${shareOf(TOTALS.earnings, PLAN.startBalance)} in ${plural(DAYS.length, 'trading day')}`} />
          <Stat size="lg" label="Total reinvested" value={usd(TOTALS.reinvested)} hint={`${shareOf(TOTALS.reinvested, TOTALS.earnings)} of earnings`} />
          <Stat size="lg" label="Total cash out" value={usd(TOTALS.cashOut)} hint={`${shareOf(TOTALS.cashOut, TOTALS.earnings)} of earnings`} />
        </dl>
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t pt-5 lg:grid-cols-4">
          {milestones.map((amount) => {
            const reached = DAYS.find((row) => row.balance >= amount)
            return (
              <Stat
                key={amount}
                label={`Reaches ${usd(amount)}`}
                value={reached ? mediumDate(reached.date) : 'Not reached'}
                hint={reached && `${grown(amount)}, trading day ${reached.day}`}
              />
            )
          })}
        </dl>
      </Card>

      <ChartCard
        projection
        title="Compound balance"
        subtitle="Closing balance of each trading day"
        rows={CHART_ROWS}
        rowKey={(row) => row.x}
        columns={[
          { header: 'Date', cell: (row) => mediumDate(row.x) },
          { header: 'Balance', cell: (row) => <Amount below pct={row.balancePct}>{usd(row.balance)}</Amount> },
        ]}
      >
        <TrendChart
          label="Line chart of the compound balance through 2027"
          data={CHART_ROWS}
          series={[{ key: 'balance', name: 'Balance', color: COLORS.plan, dashed: true }]}
          formatX={shortDate}
          formatXLong={longDate}
        />
      </ChartCard>

      <Card projection title="Compound table" subtitle="Balance includes everything reinvested so far">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1" role="group" aria-label="Group by">
            {(Object.keys(VIEWS) as View[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                onClick={() => setView(key)}
                className={`h-10 rounded-md border px-3.5 text-sm font-medium transition-colors ${view === key ? 'border-line-strong bg-raised text-ink' : 'border-transparent text-muted hover:text-ink'}`}
              >
                {VIEWS[key].label}
              </button>
            ))}
          </div>
          {view === 'day' && (
            <label>
              <span className="sr-only">Month</span>
              <select value={month} onChange={(event) => setMonth(event.target.value)} className="control">
                <option value="all">All year</option>
                {MONTHS.map((item) => (
                  <option key={item} value={item}>
                    {monthName(item)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <DataTable
          caption={`Compound table, ${VIEWS[view].label.toLowerCase()}`}
          rows={rows}
          rowKey={(row) => row.date}
          columns={columns[view]}
          pinLast
        />
        <p className="mt-5 text-sm text-faint">
          Percentages of earnings, reinvested and cash out compare with the opening balance of that
          day, week or month; total reinvested and balance compare with the starting capital.
        </p>
        <p className="mt-2 text-sm text-faint">
          Weekends and these days are skipped:{' '}
          {PLAN.holidays.map(({ date, name }) => `${name} (${shortDate(date)})`).join(', ')}.
        </p>
      </Card>
    </>
  )
}
