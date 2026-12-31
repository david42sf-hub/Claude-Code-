import { useMemo } from 'react'
import { arrivalDate, comparePaths, pathPoints, type Arrival, type Comparison } from '../domain/compare'
import { compoundTotals } from '../domain/compound'
import { longDate, mediumDate, shortDate } from '../domain/dates'
import { changeOf, leadText, plural, shareOf, usd, usdRound } from '../lib/format'
import { useAccount } from '../state/account'
import { Legend, type Series } from './charts/ChartCard'
import { COLORS, PathsChart, type ChartRow } from './charts/charts'
import { Amount, Card, DataTable, ProjectionBadge, Stat } from './ui'

const SERIES: Series[] = [
  { key: 'plan', name: 'Your plan', color: COLORS.balance },
  { key: 'compound', name: 'Compound', color: COLORS.compound },
]

/** Chart rows with a mark, and the level's name for the tooltip, on the day a path reaches it. */
function chartRows(comparison: Comparison, levels: Comparison['levels'], top?: number): ChartRow[] {
  const names = (key: 'plan' | 'compound') => {
    const found = new Map<string, string>()
    for (const level of levels) {
      const date = arrivalDate(level[key])
      // Two levels can fall on the same day.
      if (date) found.set(date, found.has(date) ? `${found.get(date)}, ${level.name}` : level.name)
    }
    return found
  }
  const [plan, compound] = [names('plan'), names('compound')]
  return pathPoints(comparison, top).map((point) => ({
    x: point.date,
    plan: point.plan,
    compound: point.compound,
    planMark: plan.has(point.date) ? 1 : null,
    compoundMark: compound.has(point.date) ? 1 : null,
    planPct: plan.get(point.date) ?? null,
    compoundPct: compound.get(point.date) ?? null,
  }))
}

const references = (levels: Comparison['levels']) =>
  levels.map(({ amount, name }) => ({ value: amount, name, shortName: name.replace('Level ', 'L') }))

function When({ arrival }: { arrival: Arrival }) {
  if (arrival.kind === 'start') return 'From the start'
  if (arrival.kind === 'never') return 'Not in 2027'
  return (
    <Amount below pct={arrival.kind === 'reached' ? 'already there' : plural(arrival.days, 'trading day')}>
      {mediumDate(arrival.date)}
    </Amount>
  )
}

/** How long each level takes with the account's own plan and with the compound, drawn together. */
export function PathComparison() {
  const { ledger, today } = useAccount()
  const { finalGoal, compound } = ledger.settings
  const comparison = useMemo(() => comparePaths(ledger, today), [ledger, today])
  const { levels, plan } = comparison
  const goal = levels.at(-1)!
  const describe = (arrival: Arrival) =>
    arrival.kind === 'start' ? 'from the start' : arrival.kind === 'never' ? 'not in 2027' : mediumDate(arrival.date)

  const last = comparison.compound.at(-1)!
  const totals = compoundTotals(comparison.compound)
  const planEnd = plan.findLast((item) => item.closing !== null && item.date <= last.date)
  const grown = (value: number) => changeOf(value - compound.startBalance, compound.startBalance)
  const ofStart = (value: number) => `${shareOf(value, compound.startBalance)} of the starting capital`

  return (
    <>
      <Card
        projection
        title="Your plan and the compound, level by level"
        subtitle={`To ${usd(finalGoal)}: your plan ${describe(goal.plan)}, compound ${describe(goal.compound)}`}
        action={<ProjectionBadge />}
      >
        <Legend series={SERIES} />
        <PathsChart
          label="Line chart of your plan and the compound up to your goal, marking the day each one reaches each level. The table below has the same dates."
          data={chartRows(comparison, levels, finalGoal)}
          series={SERIES}
          formatX={shortDate}
          formatXLong={longDate}
          levels={references(levels)}
        />
        <div className="mt-5">
          <DataTable
            caption="Your plan and the compound, level by level"
            rows={levels}
            rowKey={(item) => item.name}
            columns={[
              {
                header: 'Level',
                cell: ({ name, amount }) => (
                  <Amount
                    below
                    pct={
                      <>
                        {usd(amount)}{' '}
                        {amount > ledger.balance && (
                          <span className="block sm:inline">({changeOf(amount - ledger.balance, ledger.balance)})</span>
                        )}
                      </>
                    }
                  >
                    <span className="font-semibold">{name}</span>
                  </Amount>
                ),
              },
              { header: 'Your plan', cell: (item) => <When arrival={item.plan} /> },
              { header: 'Compound', cell: (item) => <When arrival={item.compound} /> },
              { header: 'Who gets there first', cell: leadText },
            ]}
          />
        </div>
        <p className="mt-4 text-sm text-faint">
          They start from different capital: your account from {usd(ledger.startingBalance)}, the compound from{' '}
          {usd(compound.startBalance)}. Both assume every target is met, with no losing days: theoretical, not
          guaranteed. Your plan continues from your real balance, so it moves with every result.
        </p>
      </Card>

      <Card
        projection
        title={`The compound ends 2027 with ${usd(last.balance)} (${grown(last.balance)})`}
        subtitle={`Every trading day to ${mediumDate(last.date)}, ${last.day} in all`}
        action={<ProjectionBadge />}
      >
        <dl className="mb-6 grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
          <Stat size="lg" label="Final balance" value={usdRound(last.balance)} hint={`From ${usd(compound.startBalance)}`} />
          <Stat size="lg" label="Total earned" value={usdRound(totals.earnings)} hint={ofStart(totals.earnings)} />
          <Stat size="lg" label="Total cash out" value={usdRound(totals.cashOut)} hint={ofStart(totals.cashOut)} />
          <Stat
            size="lg"
            label="Your plan that day"
            value={planEnd ? usdRound(planEnd.closing!) : '—'}
            hint={planEnd ? `${changeOf(planEnd.closing! - ledger.startingBalance, ledger.startingBalance)} since your start` : undefined}
          />
        </dl>
        <Legend series={SERIES} />
        <PathsChart
          label={`Line chart of your plan and the compound to the end of 2027. The compound ends with ${usd(last.balance)}.`}
          data={chartRows(comparison, [goal])}
          series={SERIES}
          formatX={shortDate}
          formatXLong={longDate}
          height={320}
          levels={references([goal])}
        />
        <p className="mt-4 text-sm text-faint">
          Theoretical, not guaranteed: it needs a gain on every trading day of the year, at a size that keeps
          growing with the balance. Your plan keeps its last level once it is reached. Both count every market
          day of the calendar, so your plan ends slightly apart from “Where 2027 could finish”, which uses the
          trading days a year you set.{' '}
          <a href="#compound" className="text-muted underline underline-offset-4 hover:text-ink">
            See the compound day by day
          </a>
        </p>
      </Card>
    </>
  )
}
