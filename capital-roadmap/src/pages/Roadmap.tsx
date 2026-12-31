import { Check, Flag } from 'lucide-react'
import type { CSSProperties } from 'react'
import { EditPlanButton } from '../components/PlanForm'
import { Amount, Badge, Card, PageHeader, Row, Stat } from '../components/ui'
import { mediumDate } from '../domain/dates'
import { capitalProgress, type Milestone } from '../domain/ledger'
import { targetsFor, withdrawalPct } from '../domain/levels'
import { percentOf, clamp } from '../domain/money'
import { forecastGoals, type Goal } from '../domain/projection'
import { changeOf, percent, plural, roughTime, shareOf, sizeOf, usd } from '../lib/format'
import { useAccount } from '../state/account'

type Status = 'completed' | 'active' | 'upcoming'

const nodeStyle: Record<Status, string> = {
  completed: 'border-up-mark bg-up-mark text-page',
  active: 'border-up-mark bg-page text-up ring-4 ring-up-mark/20',
  upcoming: 'border-line-strong bg-page text-faint',
}

/** How long until a milestone, by the trader's results or, before there are any, by the plan. */
function TimeToReach({ goal: { estimate, atPlan } }: { goal: Goal }) {
  return (
    <div className="mt-3 rounded-md border border-dashed border-line-strong px-3 py-2">
      <p className="text-[13px] text-muted">Estimated time</p>
      <p className="font-semibold">{estimate ? plural(estimate.tradingDays, 'trading day') : 'Not at this pace'}</p>
      {estimate ? (
        <p className="text-[13px] text-muted">
          {roughTime(estimate.calendarDays)}
          <span className="block">{mediumDate(estimate.date)}</span>
        </p>
      ) : (
        atPlan && (
          <p className="text-[13px] text-muted">{mediumDate(atPlan.date)} if every target is met</p>
        )
      )}
    </div>
  )
}

export function Roadmap() {
  const { ledger, session, today } = useAccount()
  const { settings, balance } = ledger
  const progress = capitalProgress(ledger)
  const { milestones, next, current } = progress
  const { level: activeLevel, nextLevel } = session
  const { pace, goals } = forecastGoals(ledger, session, today)
  const forecast = new Map(goals.map((goal) => [goal.amount, goal]))
  // Side by side while they fit; longer roadmaps stay in one column.
  const isRow = milestones.length <= 5
  const goalReached = milestones.at(-1)!.reached

  const statusOf = ({ level, reached }: Milestone): Status => {
    if (!level) return reached ? 'completed' : 'upcoming'
    if (level.id === activeLevel.id) return 'active'
    if (level.id === nextLevel?.id) return 'upcoming'
    return reached ? 'completed' : 'upcoming'
  }
  /** How much of the stretch after this milestone is covered. */
  const filled = (index: number) => {
    const from = milestones[index]!.amount
    const to = milestones[index + 1]!.amount
    return milestones[index + 1]!.reached ? 100 : clamp(percentOf(balance - from, to - from), 0, 100)
  }

  return (
    <>
      <PageHeader
        title="Capital Roadmap"
        description={`${plural(settings.levels.length, 'trading level')} between ${usd(settings.levels[0]!.threshold)} and ${usd(settings.finalGoal)}. Each capital threshold unlocks the next level.`}
      >
        <EditPlanButton />
      </PageHeader>

      <Card>
        <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4">
          <Stat size="lg" label="Account balance" value={usd(balance)} hint={`${changeOf(balance - ledger.startingBalance, ledger.startingBalance)} since the start`} />
          <Stat
            size="lg"
            label={next ? `To ${usd(next.amount)}` : 'Next milestone'}
            value={next ? usd(progress.toNext) : 'None left'}
            hint={
              next
                ? `${changeOf(progress.toNext, balance)} to go, ${percent(progress.segmentPct)} of this stretch done`
                : undefined
            }
          />
          <Stat
            size="lg"
            label="Current milestone"
            value={current ? usd(current.amount) : '—'}
            hint={progress.belowCurrent > 0 ? `Balance is ${usd(progress.belowCurrent)} below it` : undefined}
          />
          <Stat
            size="lg"
            label={`Progress to ${usd(settings.finalGoal)}`}
            value={percent(progress.overallPct)}
            tone="up"
            hint={`From ${usd(ledger.startingBalance)}`}
          />
        </dl>
      </Card>

      <ol
        className={`mt-2 ${isRow ? 'xl:grid xl:grid-cols-(--steps)' : ''}`}
        style={{ '--steps': `repeat(${milestones.length}, minmax(0, 1fr))` } as CSSProperties}
      >
        {milestones.map((milestone, index) => {
          const status = statusOf(milestone)
          const { level, amount, reachedOn, reached } = milestone
          const targets = level && targetsFor(level, settings)
          const isLast = index === milestones.length - 1
          return (
            <li
              key={amount}
              aria-current={status === 'active' ? 'step' : undefined}
              className={`grid grid-cols-[40px_minmax(0,1fr)] gap-x-4 ${isRow ? 'xl:block' : ''}`}
            >
              <div className={`relative flex justify-center ${isRow ? 'xl:mb-4 xl:justify-start' : ''}`}>
                {!isLast && (
                  <>
                    <span className={`absolute top-10 bottom-0 w-1 bg-line ${isRow ? 'xl:hidden' : ''}`}>
                      <span className="block w-full bg-up-mark" style={{ height: `${filled(index)}%` }} />
                    </span>
                    <span className={`absolute top-[18px] right-0 left-10 hidden h-1 bg-line ${isRow ? 'xl:block' : ''}`}>
                      <span className="block h-full bg-up-mark" style={{ width: `${filled(index)}%` }} />
                    </span>
                  </>
                )}
                <span
                  className={`relative flex size-10 shrink-0 items-center justify-center rounded-full border-2 font-semibold ${nodeStyle[status]}`}
                >
                  {status === 'completed' ? (
                    <Check size={18} strokeWidth={3} aria-hidden />
                  ) : level ? (
                    level.id
                  ) : (
                    <Flag size={17} aria-hidden />
                  )}
                </span>
              </div>

              <div className={`${isRow ? `pb-8 xl:pb-0 ${isLast ? '' : 'xl:pr-4'}` : isLast ? '' : 'pb-5'}`}>
                <div
                  className={`rounded-card border p-4 ${status === 'active' ? 'border-up-mark/70 pane' : status === 'completed' ? 'pane' : 'border-line pane-quiet'}`}
                >
                  <div className="flex min-h-7 items-center justify-between gap-2">
                    <h2 className="text-sm font-medium text-muted">
                      {level ? `Level ${level.id}` : 'Final destination'}
                    </h2>
                    {status === 'active' ? (
                      <Badge tone="up">Active</Badge>
                    ) : (
                      <span className={`text-[13px] text-faint ${level || !isRow ? '' : 'xl:hidden'}`}>
                        {status === 'completed'
                          ? 'Completed'
                          : level && level.id === nextLevel?.id
                            ? 'Next session'
                            : 'Upcoming'}
                      </span>
                    )}
                  </div>
                  <p className={`mt-1 text-2xl font-semibold tracking-tight ${reached ? '' : 'text-muted'}`}>
                    {usd(amount)}
                  </p>
                  <p className="mt-0.5 text-[13px] text-faint">
                    {reachedOn
                      ? `Reached ${mediumDate(reachedOn)}`
                      : reached
                        ? 'Starting capital'
                        : `${usd(amount - balance)} away (${changeOf(amount - balance, balance)})`}
                  </p>
                  {forecast.has(amount) && <TimeToReach goal={forecast.get(amount)!} />}
                  {level && targets ? (
                    <dl className={`mt-3 border-t pt-1 [&>div]:py-2 ${isRow ? '' : 'gap-x-10 sm:grid sm:grid-cols-2 lg:grid-cols-3'}`}>
                      <Row label="Trades a day" value={level.tradesPerDay} />
                      <Row label="Size" value={sizeOf(level)} />
                      <Row label="Gross profit" value={<Amount below pct={shareOf(targets.grossProfit, amount)}>{usd(targets.grossProfit)}</Amount>} />
                      <Row label={`Withdraw ${percent(withdrawalPct(level))}`} value={<Amount below pct={shareOf(targets.withdrawal, amount)}>{usd(targets.withdrawal)}</Amount>} />
                      <Row label={`Reinvest ${percent(level.reinvestPct)}`} value={<Amount below pct={shareOf(targets.reinvestment, amount)}>{usd(targets.reinvestment)}</Amount>} />
                      <Row label="Max loss" value={<Amount below pct={shareOf(-targets.maxLoss, amount)}>{usd(-targets.maxLoss)}</Amount>} />
                    </dl>
                  ) : (
                    <p className="mt-3 border-t pt-3 text-sm text-muted">
                      {goalReached
                        ? `Goal reached. Level ${settings.levels.at(-1)!.id} stays active unless you change it in Settings.`
                        : `From here on, Level ${settings.levels.at(-1)!.id} stays active.`}
                    </p>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      <p className="pane-loose text-sm text-faint">
        Amounts per level are daily targets, with their percentage of the level's threshold. A level activates on the trading day after the balance
        crosses its threshold, and losing days never lower it. Time counts from your next trading day.{' '}
        {pace
          ? 'Estimates assume your recorded results continue and change with every result you add'
          : 'Estimates assume every daily target is met until you record results, then follow your own pace'}
        ; they are theoretical, not guaranteed.
        {session.isManual && ' The active level is currently set by hand in Settings.'}
      </p>
    </>
  )
}
