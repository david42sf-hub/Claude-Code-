import type { Ledger, Progress } from '../domain/ledger'
import { clamp, percentOf } from '../domain/money'
import type { GoalForecast } from '../domain/projection'
import { percent, usd } from '../lib/format'
import { Rail } from './Rail'

/**
 * The whole journey drawn to scale: how far the balance is between start and goal, with the
 * day each milestone was reached or, for the ones ahead, the day it would be.
 */
export function CapitalRail({
  ledger,
  progress,
  forecast,
}: {
  ledger: Ledger
  progress: Progress
  forecast: GoalForecast
}) {
  const { settings, balance } = ledger
  const { milestones, next } = progress
  const from = Math.min(settings.levels[0]!.threshold, ledger.startingBalance)
  const to = settings.finalGoal
  const at = (amount: number) => clamp(percentOf(amount - from, to - from), 0, 100)
  const estimates = new Map(forecast.goals.map((goal) => [goal.amount, goal.estimate?.date]))
  return (
    <div>
      <Rail
        label={`Progress toward ${usd(to)}`}
        valueText={`${percent(progress.overallPct)}, balance ${usd(balance)}`}
        progress={progress.overallPct}
        position={at(balance)}
        next={next ? milestones.indexOf(next) : milestones.length - 1}
        points={milestones.map(({ amount, level, reached, reachedOn }) => ({
          amount,
          at: at(amount),
          name: level ? `Level ${level.id}` : 'Goal',
          shortName: level ? `L${level.id}` : 'Goal',
          date: reachedOn ?? estimates.get(amount) ?? null,
          reached,
        }))}
        tooClose={
          <>
            Some levels are too close to name here.{' '}
            <a href="#roadmap" className="text-muted underline underline-offset-4 hover:text-ink">
              See all of them
            </a>
          </>
        }
      />
      {forecast.goals.some((goal) => goal.estimate) && (
        <p className="mt-3 text-sm text-faint">
          {forecast.pace
            ? 'Dates ahead are estimates if your results so far continue, not guaranteed.'
            : 'Dates ahead assume every daily target is met, not guaranteed. They adjust as you record results.'}
        </p>
      )}
    </div>
  )
}
