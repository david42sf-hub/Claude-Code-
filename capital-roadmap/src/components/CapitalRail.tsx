import { mediumDate, shortDate } from '../domain/dates'
import type { Ledger, Progress } from '../domain/ledger'
import { clamp } from '../domain/money'
import type { GoalForecast } from '../domain/projection'
import type { ISODate } from '../domain/types'
import { percent, usd } from '../lib/format'

/** The year gets its own line on phones, where the milestones sit close together. */
function MilestoneDate({ date }: { date: ISODate }) {
  return (
    <span className="mt-0.5 block text-xs md:text-[13px]">
      <span className="hidden md:inline">{mediumDate(date)}</span>
      <span className="md:hidden">
        {shortDate(date)}
        <span className="block">{date.slice(0, 4)}</span>
      </span>
    </span>
  )
}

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
  const from = Math.min(settings.levels[0]!.threshold, ledger.startingBalance)
  const to = settings.finalGoal
  const at = (amount: number) => clamp(((amount - from) / (to - from)) * 100, 0, 100)
  const position = at(balance)
  const estimates = new Map(forecast.goals.map((goal) => [goal.amount, goal.atPace]))
  const hasEstimate = forecast.goals.some((goal) => goal.atPace)
  const hasDates = hasEstimate || progress.milestones.some((item) => item.reachedOn)
  return (
    <div>
      <div
        role="meter"
        aria-label={`Progress toward ${usd(to)}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress.overallPct)}
        aria-valuetext={`${percent(progress.overallPct)}, balance ${usd(balance)}`}
        className="relative h-7"
      >
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line" />
        <div
          className="absolute top-1/2 left-0 h-1.5 -translate-y-1/2 rounded-full bg-up-mark transition-[width] duration-700"
          style={{ width: `${position}%` }}
        />
        {progress.milestones.map(({ amount, reached }) => (
          <span
            key={amount}
            className={`absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 ${reached ? 'bg-ink' : 'bg-faint'}`}
            style={{ left: `clamp(1px, ${at(amount)}%, calc(100% - 1px))` }}
          />
        ))}
        <span
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-page bg-ink ring-2 ring-up-mark transition-[left] duration-700"
          style={{ left: `clamp(8px, ${position}%, calc(100% - 8px))` }}
        />
      </div>
      <ol className={`relative text-[13px] md:text-sm ${hasDates ? 'h-[84px] md:h-16' : 'h-11'}`}>
        {progress.milestones.map(({ amount, level, reached, reachedOn }, index) => {
          const date = reachedOn ?? estimates.get(amount)
          const last = index === progress.milestones.length - 1
          return (
            <li
              key={amount}
              className={`absolute top-0 whitespace-nowrap ${index === 0 ? 'text-left' : last ? '-translate-x-full text-right' : '-translate-x-1/2 text-center'} ${reached ? 'text-ink' : 'text-muted'}`}
              style={{ left: `${at(amount)}%` }}
            >
              <span className="block text-xs font-medium tabular-nums md:text-sm">
                <span className="md:hidden">${amount / 1000}K</span>
                <span className="hidden md:inline">{usd(amount)}</span>
              </span>
              <span className="block text-xs text-faint md:text-[13px]">
                {level ? (
                  <>
                    <span className="hidden md:inline">Level </span>
                    <span className="md:hidden">L</span>
                    {level.id}
                  </>
                ) : (
                  'Goal'
                )}
              </span>
              {date && <MilestoneDate date={date} />}
            </li>
          )
        })}
      </ol>
      {hasEstimate && (
        <p className="mt-3 text-sm text-faint">
          Dates ahead are estimates if your results so far continue, not guaranteed.
        </p>
      )}
    </div>
  )
}
