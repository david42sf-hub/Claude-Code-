import { useMemo, useState } from 'react'
import { formatDate, monthName, startOfMonth } from '../domain/dates'
import { planByDay, type PlanDay } from '../domain/dayPlan'
import { percentOf } from '../domain/money'
import { changeOf, percent, plural, shareOf, signedUsd, usd } from '../lib/format'
import { useAccount } from '../state/account'
import { Amount, Card, DataTable, ProjectionBadge, Signed } from './ui'

const NEXT_DAYS = 20

function Result({ item, today }: { item: PlanDay; today: string }) {
  const { day, targets, isAhead, date } = item
  if (!day) return <span className="text-faint">{date === today ? 'Today' : isAhead ? 'Ahead' : 'Not recorded'}</span>
  const against =
    day.loss > 0
      ? `${percent(percentOf(day.loss, targets.maxLoss), 0)} of max loss`
      : `${percent(percentOf(day.grossPnl, targets.grossProfit), 0)} of target`
  return (
    <Amount below pct={against}>
      <Signed value={day.grossPnl}>{signedUsd(day.grossPnl)}</Signed>
    </Amount>
  )
}

/** Every trading day with its own target and loss limit, recorded or still ahead. */
export function DayPlanCard() {
  const { ledger, today, calendarDay } = useAccount()
  const [range, setRange] = useState('next')
  const plan = useMemo(() => planByDay(ledger, today), [ledger, today])
  const months = [...new Set(plan.map((item) => startOfMonth(item.date)))]
  const selected = range === 'all' || months.includes(range) ? range : 'next'
  const rows =
    selected === 'all'
      ? plan
      : selected === 'next'
        ? plan.filter((item) => item.date >= today).slice(0, NEXT_DAYS)
        : plan.filter((item) => startOfMonth(item.date) === selected)
  const start = ledger.startingBalance

  return (
    <Card
      title="Target and max loss, day by day"
      subtitle="Days ahead assume every target is met"
      action={<ProjectionBadge />}
    >
      <label className="mb-4 block sm:w-60">
        <span className="sr-only">Days to show</span>
        <select value={selected} onChange={(event) => setRange(event.target.value)} className="control">
          <option value="next">Next {plural(NEXT_DAYS, 'trading day')}</option>
          {months.map((item) => (
            <option key={item} value={item}>
              {monthName(item)}
            </option>
          ))}
          <option value="all">All days</option>
        </select>
      </label>
      <DataTable
        caption="Target and maximum loss of each trading day"
        rows={rows}
        rowKey={(item) => item.date}
        columns={[
          {
            header: 'Day',
            cell: (item) => (
              <span className={item.date === calendarDay ? 'font-semibold text-up' : ''}>
                {formatDate(item.date, { weekday: 'short', month: 'short', day: 'numeric' })}
                <span className="block text-xs font-normal text-faint">{item.date.slice(0, 4)}</span>
              </span>
            ),
          },
          {
            header: 'Target',
            cell: (item) => (
              <Amount below pct={shareOf(item.targets.grossProfit, item.opening)}>
                <span className="font-semibold text-up">{usd(item.targets.grossProfit)}</span>
              </Amount>
            ),
          },
          {
            header: 'Max loss',
            cell: (item) => (
              <Amount below pct={shareOf(-item.targets.maxLoss, item.opening)}>
                <span className="font-semibold text-down">{usd(-item.targets.maxLoss)}</span>
              </Amount>
            ),
          },
          {
            header: 'Compound',
            cell: ({ compound }) =>
              compound === null ? (
                '—'
              ) : (
                <Amount below pct={percent(ledger.settings.compound.dailyPct)}>{usd(compound)}</Amount>
              ),
          },
          {
            header: 'Level',
            cell: ({ level, isNewLevel }) => (
              <Amount below pct={`${plural(level.tradesPerDay, 'trade')} × ${plural(level.minis, 'mini')}`}>
                <span className={isNewLevel ? 'font-semibold text-up' : ''}>
                  Level {level.id}
                  {isNewLevel && ' starts'}
                </span>
              </Amount>
            ),
          },
          { header: 'Result', cell: (item) => <Result item={item} today={calendarDay} /> },
          {
            header: 'Balance',
            cell: ({ closing, isAhead }) =>
              closing === null ? (
                '—'
              ) : (
                <Amount below pct={`${changeOf(closing - start, start)}${isAhead ? ' if met' : ''}`}>
                  <span className={isAhead ? 'text-muted' : ''}>{usd(closing)}</span>
                </Amount>
              ),
          },
        ]}
      />
      <p className="mt-4 text-sm text-faint">
        Target and max loss percentages compare with the balance each day opens with; the balance,
        with your starting capital. Compound is what your compound table earns that day, only for
        reference. The list updates with every result you record: if you earn less
        than the target, the next level starts later. Theoretical, not guaranteed. Weekends and the
        holidays of the Compound section are skipped.
      </p>
    </Card>
  )
}
