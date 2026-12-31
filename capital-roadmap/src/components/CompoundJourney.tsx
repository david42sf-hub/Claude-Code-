import { useMemo, useState } from 'react'
import { compoundDays, compoundGoals, compoundPlan, compoundTop } from '../domain/compound'
import { daysBetween, longDate, mediumDate } from '../domain/dates'
import { planByDay, planReaches } from '../domain/dayPlan'
import { cents, clamp, percentOf } from '../domain/money'
import { COMPOUND_STEPS, saveStep, savedStep } from '../lib/compoundStep'
import { changeOf, percent, plural, shareOf, usd } from '../lib/format'
import { useAccount } from '../state/account'
import { Rail } from './Rail'
import { Amount, Button, Card, DataTable, ProjectionBadge, Stat } from './ui'

const PAGE = 10

/** The compound table told like the account's own plan: next target, line to the goal and dates. */
export function CompoundJourney() {
  const { ledger, today } = useAccount()
  const { settings } = ledger
  const [step, setStep] = useState(savedStep)
  const [limit, setLimit] = useState(PAGE)
  const { startBalance, dailyPct, reinvestPct } = settings.compound
  const { rows, plan } = useMemo(
    () => ({ rows: compoundDays(compoundPlan(settings.compound)), plan: planByDay(ledger, today) }),
    [ledger, today, settings.compound],
  )
  const top = compoundTop(startBalance, step, settings.finalGoal)
  const goals = compoundGoals(rows, startBalance, step, top)

  // The same session as the account's plan: the next one once today's result is recorded.
  const session = plan.find((item) => item.isAhead)?.date ?? today
  const done = rows.filter((row) => row.date < session)
  const balance = done.at(-1)?.balance ?? startBalance
  const next = rows[done.length]
  const at = (amount: number) => clamp(percentOf(amount - startBalance, top - startBalance), 0, 100)
  const ahead = goals.findIndex((goal) => goal.amount > balance)
  const final = goals.at(-1)!.row
  const first = rows[0]!.date
  const weeks = (date: string) => Math.max(1, Math.round((daysBetween(first, date) + 1) / 7))

  return (
    <Card
      projection
      title={final ? `Compound reaches ${usd(top)} on ${mediumDate(final.date)}` : `Compound does not reach ${usd(top)} in 2027`}
      subtitle={`${usd(startBalance)} from ${mediumDate(first)}, gaining ${percent(dailyPct)} a day with ${percent(reinvestPct)} reinvested`}
      action={<ProjectionBadge />}
    >
      <div className="rounded-md border bg-well px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h3 className="font-semibold">
            Compound target<span className="font-normal text-muted">, {next ? longDate(next.date) : 'no days left'}</span>
          </h3>
          <a href="#compound" className="text-sm text-muted underline underline-offset-4 hover:text-ink">
            Edit compound
          </a>
        </div>
        {next && (
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
            <Stat size="lg" label="Target" value={usd(cents(next.earnings))} hint={`${percent(dailyPct)} of the compound balance`} />
            <Stat size="lg" label="Reinvest" value={usd(cents(next.reinvested))} hint={`${percent(reinvestPct)} of the target`} />
            <Stat size="lg" label="Cash out" value={usd(next.cashOut)} hint={`${percent(100 - reinvestPct)} of the target`} />
            <Stat size="lg" label="Balance if met" value={usd(next.balance)} hint={`${changeOf(next.balance - startBalance, startBalance)} since the start`} />
          </dl>
        )}
      </div>

      <div className="mt-7">
        <Rail
          theoretical
          label={`Compound toward ${usd(top)}`}
          valueText={`Compound balance ${usd(balance)}`}
          progress={at(balance)}
          position={at(balance)}
          next={ahead < 0 ? goals.length - 1 : ahead}
          points={goals.map(({ amount, row }) => ({
            amount,
            at: at(amount),
            name: row ? `Day ${row.day}` : '—',
            shortName: row ? `Day ${row.day}` : '—',
            date: row?.date ?? null,
            reached: balance >= amount,
          }))}
        />
      </div>

      <div className="mt-6 mb-4 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
        <h3 className="font-semibold">How long each step takes</h3>
        <div className="flex gap-1" role="group" aria-label="Show every">
          {COMPOUND_STEPS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={step === item}
              onClick={() => {
                setStep(item)
                saveStep(item)
                setLimit(PAGE)
              }}
              className={`h-10 rounded-md border px-3 text-sm font-medium transition-colors ${step === item ? 'border-line-strong bg-raised text-ink' : 'border-transparent text-muted hover:text-ink'}`}
            >
              {usd(item)}
            </button>
          ))}
        </div>
      </div>
      <DataTable
        caption="Compound milestones"
        rows={goals.slice(0, limit)}
        rowKey={(goal) => String(goal.amount)}
        columns={[
          {
            header: 'Balance',
            cell: ({ amount }) => (
              <Amount below pct={changeOf(amount - startBalance, startBalance)}>
                <span className="font-semibold">{usd(amount)}</span>
              </Amount>
            ),
          },
          {
            header: 'Time',
            cell: ({ row }) =>
              row ? <Amount below pct={`about ${plural(weeks(row.date), 'week')}`}>{plural(row.day, 'trading day')}</Amount> : '—',
          },
          { header: 'Compound', cell: ({ row }) => (row ? mediumDate(row.date) : 'Not in 2027') },
          {
            header: 'Your plan',
            cell: ({ amount }) => {
              const date = planReaches(ledger, plan, amount)
              return date === null ? '—' : date === 'Reached' ? date : mediumDate(date)
            },
          },
          {
            header: 'Target that day',
            cell: ({ row }) =>
              row ? (
                <Amount below pct={shareOf(row.earnings, row.balance - row.reinvested)}>{usd(cents(row.earnings))}</Amount>
              ) : (
                '—'
              ),
          },
        ]}
      />
      {goals.length > limit && (
        <div className="mt-4 flex items-center justify-center gap-4 text-sm text-muted">
          <span>
            Showing {limit} of {goals.length}
          </span>
          <Button onClick={() => setLimit(limit + PAGE * 3)}>Show more</Button>
        </div>
      )}
      <p className="mt-4 text-sm text-faint">
        Time counts from the first day of the compound. Your plan is the date with your own levels if every
        target is met. Both assume no losing days: theoretical, not guaranteed. The compound is a reference
        and never changes your targets.
      </p>
    </Card>
  )
}
