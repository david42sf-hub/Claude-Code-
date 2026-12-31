import { useMemo } from 'react'
import {
  arrivalDate,
  comparePaths,
  pointsUpTo,
  type Arrival,
  type LevelComparison,
  type PathEnd,
  type PathPoint,
} from '../domain/compare'
import { longDate, mediumDate, shortDate } from '../domain/dates'
import { cents } from '../domain/money'
import { changeOf, leadText, percent, plural, resultText, shareOf, usd, usdRound, withdrawnText } from '../lib/format'
import { useAccount } from '../state/account'
import { EditPlanButton } from './PlanForm'
import { Legend, type Series } from './charts/ChartCard'
import { COLORS, PathsChart, type ChartRow } from './charts/charts'
import { Amount, Card, DataTable, ProjectionBadge, Row } from './ui'

const PLAN: Series = { key: 'plan', name: 'Your plan', color: COLORS.balance }
const COMPOUND: Series = { key: 'compound', name: 'Compound', color: COLORS.compound }
const RESULTS: Series = { key: 'results', name: 'Your results', color: COLORS.results }
const TAKEN_OUT: Series[] = [
  { ...PLAN, key: 'planOut' },
  { ...COMPOUND, key: 'compoundOut' },
]

/** Chart rows with a mark, and the level's name for the tooltip, on the day a path reaches it. */
function chartRows(points: PathPoint[], levels: LevelComparison[], latest?: string): ChartRow[] {
  const names = (key: 'plan' | 'compound' | 'results') => {
    const found = new Map<string, string>()
    for (const level of levels) {
      const arrival = level[key]
      const date = arrival.kind === 'estimate' ? null : arrivalDate(arrival)
      // Two levels can fall on the same day.
      if (date) found.set(date, found.has(date) ? `${found.get(date)}, ${level.name}` : level.name)
    }
    return found
  }
  const [plan, compound, results] = [names('plan'), names('compound'), names('results')]
  return points.map((point) => ({
    x: point.date,
    plan: point.plan,
    compound: point.compound,
    results: point.results,
    planMark: plan.has(point.date) ? 1 : null,
    compoundMark: compound.has(point.date) ? 1 : null,
    // The latest result is always marked, so a single one can be seen.
    resultsMark: results.has(point.date) || point.date === latest ? 1 : null,
    planPct: plan.get(point.date) ?? null,
    compoundPct: compound.get(point.date) ?? null,
    resultsPct: results.get(point.date) ?? null,
  }))
}

const references = (levels: LevelComparison[]) =>
  levels.map(({ amount, name }) => ({ value: amount, name, shortName: name.replace('Level ', 'L') }))

function When({ arrival }: { arrival: Arrival }) {
  if (arrival.kind === 'start') return 'From the start'
  if (arrival.kind === 'never') return 'Not in 2027'
  return <Amount below pct={plural(arrival.days, 'trading day')}>{mediumDate(arrival.date)}</Amount>
}

/** What a path is worth at the end: still in the account, taken out, and both. */
function EndOfYear({ series, end, start, share }: { series: Series; end: PathEnd; start: number; share: string }) {
  const total = cents(end.balance + end.takenOut)
  return (
    <div className="rounded-md border bg-well px-4 pt-4 pb-3 sm:px-5">
      <h3 className="flex items-center gap-2 font-semibold">
        <span className="h-0.5 w-4 shrink-0" style={{ background: series.color }} />
        {series.name}
      </h3>
      <dl className="mt-1">
        <Row
          label="Left in the account"
          value={<Amount below pct={`${changeOf(end.balance - start, start)} from ${usd(start)}`}>{usdRound(end.balance)}</Amount>}
        />
        <Row
          label={`Taken out, ${share} of each gain`}
          value={<Amount below pct={`${shareOf(end.takenOut, start)} of the start`}>{usdRound(end.takenOut)}</Amount>}
        />
        <Row
          label="Both together"
          value={<Amount below pct={`${shareOf(total, start)} of the start`}>{usdRound(total)}</Amount>}
        />
      </dl>
    </div>
  )
}

/** How long each level takes with the plan and with the compound, and how the account is doing. */
export function PathComparison() {
  const { ledger, today } = useAccount()
  const { finalGoal, compound, levels: config } = ledger.settings
  const comparison = useMemo(() => comparePaths(ledger, today), [ledger, today])
  const { levels, points, end, latest, planFrom } = comparison
  const goal = levels.at(-1)!
  const describe = (arrival: Arrival) =>
    arrival.kind === 'start' ? 'from the start' : arrival.kind === 'never' ? 'not in 2027' : mediumDate(arrival.date)
  const series = latest ? [PLAN, COMPOUND, RESULTS] : [PLAN, COMPOUND]
  const gap = latest ? cents(latest.balance - latest.plan) : 0

  return (
    <>
      <Card
        projection
        title="Your plan and the compound, level by level"
        subtitle={`To ${usd(finalGoal)}: your plan ${describe(goal.plan)}, compound ${describe(goal.compound)}`}
        action={<ProjectionBadge />}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <p className="text-muted">
            {latest ? (
              <>
                On {mediumDate(latest.date)} you have{' '}
                <span className="font-medium text-ink">{usd(latest.balance)}</span>
                {gap === 0 ? (
                  ', exactly on your plan.'
                ) : (
                  <>
                    ,{' '}
                    <span className={gap > 0 ? 'text-up' : 'text-down'}>
                      {usd(Math.abs(gap))} ({percent((Math.abs(gap) / latest.plan) * 100)}) {gap > 0 ? 'above' : 'below'}
                    </span>{' '}
                    the {usd(latest.plan)} of your plan.
                  </>
                )}
              </>
            ) : (
              'Your own results will be the third line, from the first day you record.'
            )}
          </p>
          <EditPlanButton />
        </div>
        <Legend series={series} />
        <PathsChart
          label={`Line chart of your plan and the compound up to your goal${latest ? ', and your own results so far' : ''}, marking the day each one reaches each level. The table below has the same dates.`}
          data={chartRows(pointsUpTo(comparison, finalGoal), levels, latest?.date)}
          series={series}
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
              ...(latest
                ? [
                    {
                      header: 'Your results',
                      cell: ({ results }: LevelComparison) =>
                        results.kind === 'reached' || results.kind === 'estimate' ? (
                          <Amount below pct={results.kind === 'reached' ? 'reached' : 'estimated'}>
                            {mediumDate(results.date)}
                          </Amount>
                        ) : (
                          resultText(results)
                        ),
                    },
                  ]
                : []),
              { header: 'Plan or compound first', cell: leadText },
            ]}
          />
        </div>
        <p className="mt-4 text-sm text-faint">
          They start from different capital: your plan from {usd(planFrom.balance)} on{' '}
          {mediumDate(planFrom.date)}, the compound from{' '}
          {usd(compound.startBalance)}. Both assume every target is met since their first day, with no losing
          days: theoretical, not guaranteed. They stay put while your results move; change yours with Edit plan.
        </p>
      </Card>

      <Card
        projection
        title={`The compound ends 2027 with ${usd(end.compound.balance)}`}
        subtitle={
          end.plan
            ? `And your plan with ${usd(end.plan.balance)}, after taking out ${usd(end.plan.takenOut)}. On ${mediumDate(end.date)}`
            : `On ${mediumDate(end.date)}`
        }
        action={<ProjectionBadge />}
      >
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          {end.plan && <EndOfYear series={PLAN} end={end.plan} start={planFrom.balance} share={withdrawnText(config)} />}
          <EndOfYear series={COMPOUND} end={end.compound} start={compound.startBalance} share={percent(100 - compound.reinvestPct)} />
        </div>
        <h3 className="mb-3 font-semibold">Left in the account</h3>
        <Legend series={[PLAN, COMPOUND]} />
        <PathsChart
          label={`Line chart of the balance of your plan and the compound to the end of 2027. The compound ends with ${usd(end.compound.balance)}.`}
          data={chartRows(points, [goal])}
          series={[PLAN, COMPOUND]}
          formatX={shortDate}
          formatXLong={longDate}
          height={320}
          levels={references([goal])}
        />
        <h3 className="mt-7 mb-3 border-t pt-5 font-semibold">Taken out, adding up day by day</h3>
        <Legend series={TAKEN_OUT} />
        <PathsChart
          label={`Line chart of what you take out by the end of 2027: ${end.plan ? `${usd(end.plan.takenOut)} with your plan, ` : ''}${usd(end.compound.takenOut)} with the compound.`}
          data={points.map((point) => ({ x: point.date, planOut: point.planOut, compoundOut: point.compoundOut }))}
          series={TAKEN_OUT}
          formatX={shortDate}
          formatXLong={longDate}
          height={260}
        />
        <p className="mt-4 text-sm text-faint">
          Theoretical, not guaranteed: both need a gain on every trading day of the year, and the compound at a
          size that keeps growing with the balance. Your plan keeps its last level once it is reached. Both count
          every market day of the calendar, so your plan ends slightly apart from “Where 2027 could finish”,
          which uses the trading days a year you set.{' '}
          <a href="#compound" className="text-muted underline underline-offset-4 hover:text-ink">
            See the compound day by day
          </a>
        </p>
      </Card>
    </>
  )
}
