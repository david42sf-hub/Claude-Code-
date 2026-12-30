import { useState } from 'react'
import { DayTable } from '../components/DayTable'
import { RiskPanel } from '../components/RiskPanel'
import { TargetLine } from '../components/TargetCard'
import { Badge, Card, PageHeader, Row, Signed } from '../components/ui'
import { longDate, monthName, startOfMonth } from '../domain/dates'
import { cents } from '../domain/money'
import { plural, signedUsd, usd } from '../lib/format'
import { useAccount } from '../state/account'

export function Daily() {
  const { ledger, session, today } = useAccount()
  const { day, targets, level } = session
  const [month, setMonth] = useState('all')
  const months = [...new Set(ledger.days.map((item) => startOfMonth(item.date)))].reverse()
  const selected = months.includes(month) ? month : 'all'
  const days =
    selected === 'all'
      ? ledger.days
      : ledger.days.filter((item) => startOfMonth(item.date) === selected)

  return (
    <>
      <PageHeader
        title="Daily Performance"
        description="Today's result against the plan, and every recorded day at the level it was traded with."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={longDate(today)} subtitle="Actual against target" action={<Badge tone="up">Level {level.id}</Badge>}>
          <div className="grid gap-6">
            <TargetLine
              label={day ? 'Gross profit or loss' : 'Gross profit or loss, not recorded yet'}
              actual={day?.grossPnl ?? 0}
              target={targets.grossProfit}
              signed
            />
            <div className="grid gap-6 sm:grid-cols-2">
              <TargetLine label="Withdrawn" actual={day?.withdrawal ?? 0} target={targets.withdrawal} tone="out" />
              <TargetLine label="Reinvested" actual={day?.reinvestment ?? 0} target={targets.reinvestment} />
            </div>
          </div>
          <dl className="mt-5 border-t pt-1">
            <Row
              label="Difference from target"
              value={
                day ? (
                  <Signed value={day.grossPnl - targets.grossProfit}>
                    {signedUsd(cents(day.grossPnl - targets.grossProfit))}
                  </Signed>
                ) : (
                  '—'
                )
              }
            />
            <Row label="Opening balance" value={usd(day?.opening ?? ledger.balance)} />
            <Row label="Closing balance" value={day ? usd(day.closing) : '—'} />
          </dl>
        </Card>
        <RiskPanel session={session} multiplier={ledger.settings.lossMultiplier} showMethod />
      </div>

      <Card
        title="Recorded days"
        subtitle={plural(days.length, 'day')}
        action={
          months.length > 1 && (
            <label className="-my-1 block">
              <span className="sr-only">Month</span>
              <select value={selected} onChange={(event) => setMonth(event.target.value)} className="control">
                <option value="all">All months</option>
                {months.map((item) => (
                  <option key={item} value={item}>
                    {monthName(item)}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      >
        {days.length ? (
          <DayTable key={selected} days={days} />
        ) : (
          <p className="py-8 text-center text-sm text-faint">
            No results yet. Record a day and it appears here with its target, withdrawal and closing
            balance.
          </p>
        )}
      </Card>
    </>
  )
}
