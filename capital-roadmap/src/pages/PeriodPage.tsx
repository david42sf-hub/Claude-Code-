import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { ChartCard } from '../components/charts/ChartCard'
import { COLORS, PnlChart, TrendChart } from '../components/charts/charts'
import { TargetLine } from '../components/TargetCard'
import { Amount, Card, DataTable, IconButton, Meter, PageHeader, Row, Signed, type Column } from '../components/ui'
import { formatDate, longDate, monthName, shortDate } from '../domain/dates'
import { cents, percentOf } from '../domain/money'
import { listPeriods, periodBalanceSeries, type Period, type PeriodKind } from '../domain/periods'
import { changeOf, percent, plural, shareOf, signedUsd, usd } from '../lib/format'
import { useAccount } from '../state/account'

const COPY = {
  week: {
    title: 'Weekly Performance',
    description: 'Monday to Sunday. Each trading day counts at the level that was active that day.',
    noun: 'week',
  },
  month: {
    title: 'Monthly Performance',
    description: 'Calendar months. Each trading day counts at the level that was active that day.',
    noun: 'month',
  },
}

export function PeriodPage({ kind }: { kind: PeriodKind }) {
  const { ledger, today, calendarDay } = useAccount()
  const periods = listPeriods(ledger, kind, today)
  const [start, setStart] = useState<string | null>(null)
  const found = periods.findIndex((item) => item.start === start)
  const index = found < 0 ? periods.length - 1 : found
  const period = periods[index]!
  const previous = periods[index - 1]
  const { title, description, noun } = COPY[kind]
  const { targets, slices, days } = period
  const open = period.plannedDays - days.length
  const isCurrent = period.start <= today && today <= period.end

  const balanceRows = periodBalanceSeries(period).map((point, position) => ({
    x: position === 0 ? 'open' : point.date,
    balance: point.balance,
    balancePct: changeOf(point.balance - period.opening, period.opening),
  }))
  const dayRows = days.map((day) => ({
    x: day.date,
    pnl: day.grossPnl,
    pnlPct: changeOf(day.grossPnl, day.opening),
    target: day.targets.grossProfit,
    targetPct: shareOf(day.targets.grossProfit, day.opening),
  }))
  const formatOpen = (format: (x: string) => string) => (x: string) => (x === 'open' ? 'Open' : format(x))
  const historyRows = periods.map((item) => ({
    x: item.start,
    pnl: item.pnl,
    pnlPct: changeOf(item.pnl, item.opening),
    target: item.targets.grossProfit,
    targetPct: shareOf(item.targets.grossProfit, item.opening),
  }))
  const formatPeriod = (x: string) =>
    kind === 'month' ? formatDate(x, { month: 'short', year: '2-digit' }) : shortDate(x)

  const historyColumns: Column<Period>[] = [
    { header: kind === 'month' ? 'Month' : 'Week', cell: (p) => p.label },
    { header: 'Days', cell: (p) => `${p.days.length}/${p.plannedDays}` },
    { header: 'Target', cell: (p) => <Amount below pct={shareOf(p.targets.grossProfit, p.opening)}>{usd(p.targets.grossProfit)}</Amount> },
    { header: 'Actual P&L', cell: (p) => <Amount below pct={changeOf(p.pnl, p.opening)}><Signed value={p.pnl}>{signedUsd(p.pnl)}</Signed></Amount> },
    { header: '% of target', cell: (p) => percent(p.achievedPct, 0) },
    { header: 'Withdrawn', cell: (p) => <Amount below pct={shareOf(p.withdrawals, p.opening)}>{usd(p.withdrawals)}</Amount> },
    { header: 'Reinvested', cell: (p) => <Amount below pct={shareOf(p.reinvestment, p.opening)}>{usd(p.reinvestment)}</Amount> },
    { header: 'Losses', cell: (p) => <Amount below pct={shareOf(-p.losses, p.opening)}>{usd(-p.losses)}</Amount> },
    { header: 'Net growth', cell: (p) => <Amount below pct={changeOf(p.netGrowth, p.opening)}><Signed value={p.netGrowth}>{signedUsd(p.netGrowth)}</Signed></Amount> },
    { header: 'Closing balance', cell: (p) => <Amount below pct={changeOf(p.closing - ledger.startingBalance, ledger.startingBalance)}>{usd(p.closing)}</Amount> },
  ]

  return (
    <>
      <PageHeader title={title} description={description}>
        <IconButton
          label={`Previous ${noun}`}
          disabled={index === 0}
          onClick={() => setStart(periods[index - 1]!.start)}
        >
          <ChevronLeft size={18} />
        </IconButton>
        <label>
          <span className="sr-only">Select {noun}</span>
          <select
            value={period.start}
            onChange={(event) => setStart(event.target.value)}
            className="control min-w-48"
          >
            {periods.toReversed().map((item) => (
              <option key={item.start} value={item.start}>
                {item.label}
                {item.start <= today && today <= item.end ? ` (${calendarDay < today ? 'first' : 'this'} ${noun})` : ''}
              </option>
            ))}
          </select>
        </label>
        <IconButton
          label={`Next ${noun}`}
          disabled={index === periods.length - 1}
          onClick={() => setStart(periods[index + 1]!.start)}
        >
          <ChevronRight size={18} />
        </IconButton>
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <Card
          title={period.label}
          subtitle={`${days.length} of ${plural(period.plannedDays, 'trading day')} recorded`}
        >
          <div className="grid gap-7">
            <TargetLine
              label="Gross profit"
              actual={period.pnl}
              target={targets.grossProfit}
              signed
              capital={period.opening}
              hint={
                days.length
                  ? `Recorded days alone: ${percent(period.pacePct, 0)} of their ${usd(period.targetToDate)} target`
                  : undefined
              }
            />
            <div className="grid gap-7 sm:grid-cols-2">
              <TargetLine label="Withdrawals" actual={period.withdrawals} target={targets.withdrawal} tone="out" capital={period.opening} />
              <TargetLine label="Reinvestment" actual={period.reinvestment} target={targets.reinvestment} capital={period.opening} />
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-3 text-sm text-muted">
                <span>Losses on losing days</span>
                <span className="tabular-nums">{percent(percentOf(period.losses, targets.maxLoss), 0)} of maximum</span>
              </div>
              <p className="mt-1 mb-2.5 flex flex-wrap items-baseline gap-x-2">
                <span className="text-xl font-semibold tracking-tight">{usd(-period.losses)}</span>
                <span className="text-sm font-medium text-muted">{shareOf(-period.losses, period.opening)}</span>
                <span className="text-sm text-faint">
                  theoretical maximum {usd(-targets.maxLoss)} ({shareOf(-targets.maxLoss, period.opening)})
                </span>
              </p>
              <Meter
                label="Losses against the theoretical maximum"
                value={percentOf(period.losses, targets.maxLoss)}
                tone="down"
              />
              <p className="mt-2 text-sm text-faint">
                The maximum adds up every daily ceiling. It is a limit, never a target.
              </p>
            </div>
          </div>
        </Card>

        <div className="grid content-start gap-5">
          <Card title="Capital">
            <dl>
              <Row label="Opening balance" value={usd(period.opening)} />
              <Row
                label="Gross profit or loss"
                value={
                  <Amount pct={changeOf(period.pnl, period.opening)}>
                    <Signed value={period.pnl}>{signedUsd(period.pnl)}</Signed>
                  </Amount>
                }
              />
              <Row label="Withdrawals" value={<Amount pct={shareOf(-period.withdrawals, period.opening)}>{usd(-period.withdrawals)}</Amount>} />
              {period.adjustments !== 0 && (
                <Row label="Balance adjustments" value={<Amount pct={changeOf(period.adjustments, period.opening)}>{signedUsd(period.adjustments)}</Amount>} />
              )}
              <Row
                label="Net capital growth"
                value={
                  <Amount pct={changeOf(period.netGrowth, period.opening)}>
                    <Signed value={period.netGrowth}>{signedUsd(period.netGrowth)}</Signed>
                  </Amount>
                }
              />
              <Row label={isCurrent ? 'Current balance' : 'Closing balance'} value={
                  <Amount pct={changeOf(period.closing - period.opening, period.opening)}>{usd(period.closing)}</Amount>
                } />
            </dl>
          </Card>
          <Card title="How the target is built">
            <dl>
              {slices.map((slice) => {
                const count = slice.recorded + slice.open
                return (
                  <Row
                    key={slice.level.id}
                    label={`Level ${slice.level.id}: ${plural(count, 'day')} × ${usd(slice.perDay.grossProfit)}`}
                    value={
                      <Amount pct={shareOf(count * slice.perDay.grossProfit, targets.grossProfit, 0)}>
                        {usd(count * slice.perDay.grossProfit)}
                      </Amount>
                    }
                  />
                )
              })}
            </dl>
            {open > 0 && (
              <p className="mt-3 text-sm text-faint">
                {plural(open, 'day')} without a result {open === 1 ? 'counts' : 'count'} at the level
                active {isCurrent ? 'now' : `at the end of the ${noun}`}.
              </p>
            )}
          </Card>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="Balance evolution"
          subtitle={period.label}
          rows={balanceRows}
          rowKey={(row) => row.x}
          emptyMessage={`No results recorded this ${noun}.`}
          columns={[
            { header: 'Date', cell: (row) => formatOpen(longDate)(row.x) },
            { header: 'Balance', cell: (row) => <Amount below pct={row.balancePct}>{usd(row.balance)}</Amount> },
          ]}
        >
          <TrendChart
            label={`Line chart of the account balance during ${period.label}`}
            data={balanceRows}
            series={[{ key: 'balance', name: 'Balance', color: COLORS.balance }]}
            formatX={formatOpen(shortDate)}
            formatXLong={formatOpen(longDate)}
          />
        </ChartCard>
        <ChartCard
          title="Result by day"
          subtitle="Bars are actual results, the dashed line is each day's target"
          rows={dayRows}
          rowKey={(row) => row.x}
          emptyMessage={`No results recorded this ${noun}.`}
          columns={[
            { header: 'Date', cell: (row) => longDate(row.x) },
            { header: 'Actual P&L', cell: (row) => <Amount below pct={row.pnlPct}>{signedUsd(row.pnl)}</Amount> },
            { header: 'Target', cell: (row) => <Amount below pct={row.targetPct}>{usd(row.target)}</Amount> },
          ]}
        >
          <PnlChart
            label={`Bar chart of daily results during ${period.label}`}
            data={dayRows}
            name="Actual P&L"
            targetName="Target"
            formatX={shortDate}
            formatXLong={longDate}
          />
        </ChartCard>
      </div>

      {kind === 'month' && (
        <ChartCard
          title="Month by month"
          subtitle={
            previous
              ? `${period.label} is ${signedUsd(cents(period.pnl - previous.pnl))} against ${monthName(previous.start)}`
              : 'Comparison starts with your second month'
          }
          rows={ledger.days.length ? historyRows : []}
          rowKey={(row) => row.x}
          columns={[
            { header: 'Month', cell: (row) => monthName(row.x) },
            { header: 'Actual P&L', cell: (row) => <Amount below pct={row.pnlPct}>{signedUsd(row.pnl)}</Amount> },
            { header: 'Target', cell: (row) => <Amount below pct={row.targetPct}>{usd(row.target)}</Amount> },
          ]}
        >
          <PnlChart
            label="Bar chart of monthly results against their targets"
            data={historyRows}
            name="Actual P&L"
            targetName="Target"
            formatX={formatPeriod}
            formatXLong={monthName}
          />
        </ChartCard>
      )}

      <Card title={`All ${noun}s`}>
        <DataTable
          caption={`Results by ${noun}`}
          columns={historyColumns}
          rows={periods.toReversed()}
          rowKey={(item) => item.start}
        />
        <p className="mt-4 text-sm text-faint">
          Percentages under each amount compare it with the balance the {noun} opened with. The one
          under the closing balance is the growth since your starting capital.
        </p>
      </Card>
    </>
  )
}
