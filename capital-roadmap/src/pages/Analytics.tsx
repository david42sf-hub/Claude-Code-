import { useState } from 'react'
import { ChartCard } from '../components/charts/ChartCard'
import { COLORS, PnlChart, TrendChart } from '../components/charts/charts'
import { Amount, Card, Field, PageHeader, Stat, pnlTone } from '../components/ui'
import {
  computeMetrics,
  daysInRange,
  groupPnl,
  presetRange,
  type RangePreset,
} from '../domain/analytics'
import { formatDate, longDate, monthName, shortDate } from '../domain/dates'
import { stateAt } from '../domain/ledger'
import { cents } from '../domain/money'
import { simulate } from '../domain/projection'
import { changeOf, percent, plural, shareOf, signedUsd, usd } from '../lib/format'
import { useAccount } from '../state/account'

const PRESETS: { value: RangePreset; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'month', label: 'Current month' },
  { value: 'prev-month', label: 'Previous month' },
  { value: 'year', label: 'Current year' },
  { value: 'custom', label: 'Custom' },
]

export function Analytics() {
  const { ledger, today } = useAccount()
  const [preset, setPreset] = useState<RangePreset>('all')
  const [custom, setCustom] = useState({ from: ledger.days[0]?.date ?? today, to: today })
  const range = preset === 'custom' ? custom : presetRange(preset, today)
  const invalid = preset === 'custom' && (!custom.from || !custom.to || custom.from > custom.to)
  const days = invalid ? [] : daysInRange(ledger, range)
  const metrics = computeMetrics(days)
  const first = days[0]

  // The plan starts where the account stood when the range began.
  const plan = first
    ? simulate({
        settings: ledger.settings,
        startBalance: first.opening,
        peak: stateAt(ledger, first.date, { before: true }).peak,
        days: days.length,
      })
    : null
  const capital = first?.opening ?? 0
  let withdrawn = 0
  let reinvested = 0
  const rows = days.map((day, index) => {
    withdrawn = cents(withdrawn + day.withdrawal)
    reinvested = cents(reinvested + day.reinvestment)
    const planned = plan!.points[index + 1]!.balance
    return {
      x: day.date,
      balance: day.closing,
      balancePct: changeOf(day.closing - capital, capital),
      pnl: day.grossPnl,
      pnlPct: changeOf(day.grossPnl, day.opening),
      withdrawn,
      withdrawnPct: shareOf(withdrawn, capital),
      reinvested,
      reinvestedPct: shareOf(reinvested, capital),
      plan: planned,
      planPct: changeOf(planned - capital, capital),
      taken: day.cumulativeWithdrawals,
      takenPct: shareOf(day.cumulativeWithdrawals, capital),
    }
  })
  const weeks = groupPnl(days, 'week').map((item) => ({
    x: item.start,
    pnl: item.pnl,
    pnlPct: changeOf(item.pnl, item.opening),
  }))
  const months = groupPnl(days, 'month').map((item) => ({
    x: item.start,
    pnl: item.pnl,
    pnlPct: changeOf(item.pnl, item.opening),
  }))

  const references = [
    ...ledger.settings.levels.map((level) => ({
      value: level.threshold,
      label: `Level ${level.id} · ${usd(level.threshold)}`,
    })),
    { value: ledger.settings.finalGoal, label: `Goal · ${usd(ledger.settings.finalGoal)}` },
  ]
  const dated = { formatX: shortDate, formatXLong: longDate }
  const monthTick = (x: string) => formatDate(x, { month: 'short', year: '2-digit' })
  const empty = ledger.days.length ? 'No results in this range.' : undefined
  const common = { rows, rowKey: (row: { x: string }) => row.x, emptyMessage: empty }
  const dateColumn = { header: 'Date', cell: (row: { x: string }) => longDate(row.x) }

  return (
    <>
      <PageHeader title="Analytics" description="How the account has performed over the range you choose. Percentages compare with the balance at the start of the range, or of each day, week or month for its own result." />

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Date range">
          {PRESETS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={preset === item.value}
              onClick={() => setPreset(item.value)}
              className={`h-10 rounded-md border px-3.5 text-sm font-medium transition-colors ${preset === item.value ? 'border-line-strong bg-raised text-ink' : 'border-transparent text-muted hover:text-ink'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <div className="flex flex-wrap gap-3">
            {(['from', 'to'] as const).map((key) => (
              <Field key={key} label={key === 'from' ? 'From' : 'To'}>
                {(props) => (
                  <input
                    {...props}
                    aria-invalid={invalid}
                    type="date"
                    value={custom[key]}
                    onChange={(event) => setCustom({ ...custom, [key]: event.target.value })}
                    className="control"
                  />
                )}
              </Field>
            ))}
          </div>
        )}
      </div>
      {invalid && <p className="text-sm text-down">The start date must be before the end date.</p>}

      <Card>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-7 md:grid-cols-3 lg:grid-cols-4">
          <Stat
            label="Net profit"
            value={signedUsd(metrics.netProfit)}
            tone={pnlTone(metrics.netProfit)}
            hint={`${changeOf(metrics.netProfit, capital)} in ${plural(metrics.days, 'recorded day')}`}
          />
          <Stat label="Total gross profit" value={usd(metrics.grossProfit)} hint={`${shareOf(metrics.grossProfit, capital)}, winning days only`} />
          <Stat label="Total withdrawals" value={usd(metrics.withdrawals)} hint={shareOf(metrics.withdrawals, capital)} />
          <Stat label="Total reinvestment" value={usd(metrics.reinvestment)} hint={shareOf(metrics.reinvestment, capital)} />
          <Stat
            label="Net account growth"
            value={signedUsd(metrics.netGrowth)}
            tone={pnlTone(metrics.netGrowth)}
            hint={`${changeOf(metrics.netGrowth, capital)}, net profit − withdrawals`}
          />
          <Stat
            label="Winning days"
            value={metrics.winningDays}
            hint={`${percent(metrics.winRate)} win rate`}
          />
          <Stat
            label="Losing days"
            value={metrics.losingDays}
            hint={`${shareOf(metrics.losingDays, metrics.days)} of days${metrics.flatDays ? `, ${plural(metrics.flatDays, 'flat day')}` : ''}`}
          />
          <Stat label="Average daily profit" value={signedUsd(metrics.averageDay)} hint={`${changeOf(metrics.averageDay, capital)}, all recorded days`} />
          <Stat label="Average winning day" value={usd(metrics.averageWin)} hint={shareOf(metrics.averageWin, capital)} />
          <Stat label="Average daily loss" value={usd(-metrics.averageLoss)} hint={`${shareOf(-metrics.averageLoss, capital)}, losing days only`} />
          <Stat
            label="Profit factor"
            value={metrics.profitFactor === null ? '—' : metrics.profitFactor.toFixed(2)}
            hint={metrics.profitFactor === null ? 'Needs a losing day' : 'Gross profit ÷ gross loss'}
          />
          <Stat
            label="Maximum drawdown"
            value={usd(-metrics.maxDrawdown)}
            hint={`${percent(metrics.maxDrawdownPct)} from peak, excluding withdrawals`}
          />
        </dl>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard
          {...common}
          title="Account balance"
          subtitle="Closing balance, with capital milestones"
          className="lg:col-span-2"
          columns={[dateColumn, { header: 'Closing balance', cell: (row) => <Amount below pct={row.balancePct}>{usd(row.balance)}</Amount> }]}
        >
          <TrendChart
            label="Line chart of closing account balance"
            data={rows}
            series={[{ key: 'balance', name: 'Closing balance', color: COLORS.balance }]}
            references={references}
            height={280}
            {...dated}
          />
        </ChartCard>

        <ChartCard
          {...common}
          title="Actual against projected"
          subtitle="Projected assumes every recorded day met its full target"
          legend={[
            { key: 'balance', name: 'Actual balance', color: COLORS.balance },
            { key: 'plan', name: 'Projected balance', color: COLORS.plan, dashed: true },
          ]}
          columns={[
            dateColumn,
            { header: 'Actual', cell: (row) => <Amount below pct={row.balancePct}>{usd(row.balance)}</Amount> },
            { header: 'Projected', cell: (row) => <Amount below pct={row.planPct}>{usd(row.plan)}</Amount> },
            { header: 'Difference', cell: (row) => <Amount below pct={changeOf(row.balance - row.plan, row.plan)}>{signedUsd(cents(row.balance - row.plan))}</Amount> },
          ]}
        >
          <TrendChart
            label="Line chart comparing actual and projected balance"
            data={rows}
            series={[
              { key: 'balance', name: 'Actual', color: COLORS.balance },
              { key: 'plan', name: 'Projected', color: COLORS.plan, dashed: true },
            ]}
            {...dated}
          />
        </ChartCard>

        <ChartCard
          {...common}
          title="Capital growth"
          subtitle="Total wealth: money in the account plus everything withdrawn"
          legend={[
            { key: 'balance', name: 'In the account', color: COLORS.balance },
            { key: 'taken', name: 'Withdrawn to date', color: COLORS.withdrawn },
          ]}
          columns={[
            dateColumn,
            { header: 'In the account', cell: (row) => <Amount below pct={row.balancePct}>{usd(row.balance)}</Amount> },
            { header: 'Withdrawn', cell: (row) => <Amount below pct={row.takenPct}>{usd(row.taken)}</Amount> },
            { header: 'Total wealth', cell: (row) => <Amount below pct={changeOf(row.balance + row.taken - capital, capital)}>{usd(cents(row.balance + row.taken))}</Amount> },
          ]}
        >
          <TrendChart
            label="Stacked area chart of account balance plus accumulated withdrawals"
            data={rows}
            series={[
              { key: 'balance', name: 'In the account', color: COLORS.balance },
              { key: 'taken', name: 'Withdrawn to date', color: COLORS.withdrawn },
            ]}
            area
            stacked
            {...dated}
          />
        </ChartCard>

        <ChartCard
          {...common}
          title="Daily profits and losses"
          subtitle="Gross result of each day"
          className="lg:col-span-2"
          columns={[dateColumn, { header: 'P&L', cell: (row) => <Amount below pct={row.pnlPct}>{signedUsd(row.pnl)}</Amount> }]}
        >
          <PnlChart label="Bar chart of daily profit and loss" data={rows} name="P&L" {...dated} />
        </ChartCard>

        <ChartCard
          title="Weekly results"
          subtitle="Accumulated P&L of each week"
          rows={weeks}
          rowKey={(row) => row.x}
          emptyMessage={empty}
          columns={[
            { header: 'Week of', cell: (row) => longDate(row.x) },
            { header: 'P&L', cell: (row) => <Amount below pct={row.pnlPct}>{signedUsd(row.pnl)}</Amount> },
          ]}
        >
          <PnlChart
            label="Bar chart of weekly profit and loss"
            data={weeks}
            name="P&L"
            formatX={shortDate}
            formatXLong={(x) => `Week of ${shortDate(x)}`}
          />
        </ChartCard>
        <ChartCard
          title="Monthly results"
          subtitle="Accumulated P&L of each month"
          rows={months}
          rowKey={(row) => row.x}
          emptyMessage={empty}
          columns={[
            { header: 'Month', cell: (row) => monthName(row.x) },
            { header: 'P&L', cell: (row) => <Amount below pct={row.pnlPct}>{signedUsd(row.pnl)}</Amount> },
          ]}
        >
          <PnlChart
            label="Bar chart of monthly profit and loss"
            data={months}
            name="P&L"
            formatX={monthTick}
            formatXLong={monthName}
          />
        </ChartCard>

        <ChartCard
          {...common}
          title="Total withdrawals"
          subtitle="Accumulated over the range"
          columns={[dateColumn, { header: 'Withdrawn', cell: (row) => <Amount below pct={row.withdrawnPct}>{usd(row.withdrawn)}</Amount> }]}
        >
          <TrendChart
            label="Area chart of accumulated withdrawals"
            data={rows}
            series={[{ key: 'withdrawn', name: 'Withdrawn', color: COLORS.withdrawn }]}
            area
            {...dated}
          />
        </ChartCard>
        <ChartCard
          {...common}
          title="Total reinvested profits"
          subtitle="Accumulated over the range, already part of the balance"
          columns={[dateColumn, { header: 'Reinvested', cell: (row) => <Amount below pct={row.reinvestedPct}>{usd(row.reinvested)}</Amount> }]}
        >
          <TrendChart
            label="Area chart of accumulated reinvested profits"
            data={rows}
            series={[{ key: 'reinvested', name: 'Reinvested', color: COLORS.balance }]}
            area
            {...dated}
          />
        </ChartCard>
      </div>
    </>
  )
}
