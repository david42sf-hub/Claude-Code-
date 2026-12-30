import type { Ledger, Progress } from '../domain/ledger'
import { clamp } from '../domain/money'
import { percent, usd } from '../lib/format'

/** The whole journey drawn to scale: how far the balance is between start and goal. */
export function CapitalRail({ ledger, progress }: { ledger: Ledger; progress: Progress }) {
  const { settings, balance } = ledger
  const from = Math.min(settings.levels[0]!.threshold, ledger.startingBalance)
  const to = settings.finalGoal
  const at = (amount: number) => clamp(((amount - from) / (to - from)) * 100, 0, 100)
  const position = at(balance)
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
      <ol className="relative h-11 text-sm">
        {progress.milestones.map(({ amount, level, reached }, index) => {
          const last = index === progress.milestones.length - 1
          return (
            <li
              key={amount}
              className={`absolute top-0 whitespace-nowrap ${index === 0 ? 'text-left' : last ? '-translate-x-full text-right' : '-translate-x-1/2 text-center'} ${reached ? 'text-ink' : 'text-faint'}`}
              style={{ left: `${at(amount)}%` }}
            >
              <span className="block font-medium tabular-nums">
                <span className="sm:hidden">${amount / 1000}K</span>
                <span className="hidden sm:inline">{usd(amount)}</span>
              </span>
              <span className="block text-[13px] text-faint">
                {level ? (
                  <>
                    <span className="hidden sm:inline">Level </span>
                    <span className="sm:hidden">L</span>
                    {level.id}
                  </>
                ) : (
                  'Goal'
                )}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
