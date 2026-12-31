import { useMemo, useState } from 'react'
import { CompoundForm } from '../components/CompoundForm'
import { ChartCard } from '../components/charts/ChartCard'
import { COLORS, TrendChart } from '../components/charts/charts'
import { Amount, Card, DataTable, PageHeader, ProjectionBadge, Stat, type Column } from '../components/ui'
import {
  compoundDays,
  compoundPlan,
  compoundTotals,
  groupCompound,
  type CompoundRow,
} from '../domain/compound'
import { addDays, longDate, mediumDate, monthName, shortDate, startOfMonth } from '../domain/dates'
import { cents } from '../domain/money'
import type { CompoundSettings } from '../domain/types'
import { changeOf, percent, plural, shareOf, usd } from '../lib/format'
import { useAccount } from '../state/account'

type View = 'day' | 'week' | 'month'
const money = (value: number) => usd(cents(value))

/** Everything the page shows, from the trader's own numbers. */
function calculate(settings: CompoundSettings) {
  const plan = compoundPlan(settings)
  const days = compoundDays(plan)
  const grown = (balance: number) => changeOf(balance - plan.startBalance, plan.startBalance)
  /** Share of the balance the day, week or month opened with. */
  const ofOpening = (row: CompoundRow, value: number) => (
    <Amount below pct={shareOf(value, row.balance - row.reinvested, 2)}>
      {money(value)}
    </Amount>
  )
  const amounts: Column<CompoundRow>[] = [
    { header: 'Earnings', cell: (row) => ofOpening(row, row.earnings) },
    { header: `Reinvested (${percent(plan.reinvestPct)})`, cell: (row) => ofOpening(row, row.reinvested) },
    { header: 'Cash out', cell: (row) => ofOpening(row, row.cashOut) },
    {
      header: 'Total reinvested',
      cell: (row) => (
        <Amount below pct={shareOf(row.accumulated, plan.startBalance)}>
          {money(row.accumulated)}
        </Amount>
      ),
    },
    {
      header: 'Balance',
      cell: (row) => (
        <Amount below pct={grown(row.balance)}>
          <span className="font-medium">{money(row.balance)}</span>
        </Amount>
      ),
    },
  ]
  const views: Record<View, { label: string; rows: CompoundRow[]; columns: Column<CompoundRow>[] }> = {
    day: {
      label: 'Daily',
      rows: days,
      columns: [
        { header: 'Date', cell: (row) => mediumDate(row.date) },
        { header: 'Day', cell: (row) => row.day },
        ...amounts,
      ],
    },
    week: {
      label: 'Weekly',
      rows: groupCompound(days, 'week'),
      columns: [{ header: 'Week ending', cell: (row) => mediumDate(row.date) }, ...amounts],
    },
    month: {
      label: 'Monthly',
      rows: groupCompound(days, 'month'),
      columns: [{ header: 'Month', cell: (row) => monthName(row.date) }, ...amounts],
    },
  }
  // The opening point sits before the first trading day.
  const opening = days[0]!.date > plan.startDate ? plan.startDate : addDays(plan.startDate, -1)
  const chart = [
    { x: opening, balance: plan.startBalance },
    ...days.map((row) => ({ x: row.date, balance: row.balance })),
  ].map((row) => ({ ...row, balancePct: grown(row.balance) }))
  return { plan, days, grown, views, chart, totals: compoundTotals(days), months: views.month.rows.map((row) => row.date) }
}

export function Compound() {
  const { workspace, today } = useAccount()
  const { levels, finalGoal, compound } = workspace.settings
  const { plan, days, grown, views, chart, totals, months } = useMemo(() => calculate(compound), [compound])
  const [view, setView] = useState<View>('day')
  const [chosen, setMonth] = useState(() => startOfMonth(today))
  const month = chosen === 'all' || months.includes(chosen) ? chosen : months[0]!
  const all = views[view].rows
  const rows =
    view === 'day' && month !== 'all' ? all.filter((row) => startOfMonth(row.date) === month) : all
  const milestones = [...levels.map((level) => level.threshold), finalGoal].filter(
    (amount) => amount > plan.startBalance,
  )

  return (
    <>
      <PageHeader
        title="Compound"
        description={`${usd(plan.startBalance)} growing ${percent(plan.dailyPct)} every trading day from ${mediumDate(days[0]!.date)}, with ${percent(plan.reinvestPct)} reinvested and ${percent(100 - plan.reinvestPct)} cashed out. It assumes no losing days and is separate from your account.`}
      >
        <ProjectionBadge />
      </PageHeader>

      <CompoundForm />

      <Card projection>
        <dl className="grid gap-x-6 gap-y-6 min-[440px]:grid-cols-2 lg:grid-cols-4">
          <Stat
            size="lg"
            label="Final balance"
            value={usd(days.at(-1)!.balance)}
            hint={`${grown(days.at(-1)!.balance)} by ${mediumDate(days.at(-1)!.date)}`}
          />
          <Stat size="lg" label="Total earnings" value={usd(totals.earnings)} hint={`${shareOf(totals.earnings, plan.startBalance)} in ${plural(days.length, 'trading day')}`} />
          <Stat size="lg" label="Total reinvested" value={usd(totals.reinvested)} hint={`${shareOf(totals.reinvested, totals.earnings)} of earnings`} />
          <Stat size="lg" label="Total cash out" value={usd(totals.cashOut)} hint={`${shareOf(totals.cashOut, totals.earnings)} of earnings`} />
        </dl>
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t pt-5 lg:grid-cols-4">
          {milestones.map((amount) => {
            const reached = days.find((row) => row.balance >= amount)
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
        rows={chart}
        rowKey={(row) => row.x}
        columns={[
          { header: 'Date', cell: (row) => mediumDate(row.x) },
          { header: 'Balance', cell: (row) => <Amount below pct={row.balancePct}>{usd(row.balance)}</Amount> },
        ]}
      >
        <TrendChart
          label="Line chart of the compound balance through 2027"
          data={chart}
          series={[{ key: 'balance', name: 'Balance', color: COLORS.compound, dashed: true }]}
          formatX={shortDate}
          formatXLong={longDate}
        />
      </ChartCard>

      <Card projection title="Compound table" subtitle="Balance includes everything reinvested so far">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1" role="group" aria-label="Group by">
            {(Object.keys(views) as View[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                onClick={() => setView(key)}
                className={`h-10 rounded-md border px-3.5 text-sm font-medium transition-colors ${view === key ? 'border-line-strong bg-raised text-ink' : 'border-transparent text-muted hover:text-ink'}`}
              >
                {views[key].label}
              </button>
            ))}
          </div>
          {view === 'day' && (
            <label>
              <span className="sr-only">Month</span>
              <select value={month} onChange={(event) => setMonth(event.target.value)} className="control">
                <option value="all">All year</option>
                {months.map((item) => (
                  <option key={item} value={item}>
                    {monthName(item)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <DataTable
          caption={`Compound table, ${views[view].label.toLowerCase()}`}
          rows={rows}
          rowKey={(row) => row.date}
          columns={views[view].columns}
          pinLast
        />
        <p className="mt-5 text-sm text-faint">
          Percentages of earnings, reinvested and cash out compare with the opening balance of that
          day, week or month; total reinvested and balance compare with the starting capital.
        </p>
        <p className="mt-2 text-sm text-faint">
          Weekends and these days are skipped:{' '}
          {plan.holidays.map(({ date, name }) => `${name} (${shortDate(date)})`).join(', ')}.
        </p>
      </Card>
    </>
  )
}
