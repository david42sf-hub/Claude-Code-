import { ArrowRight, Hand } from 'lucide-react'
import { ChartCard } from '../components/charts/ChartCard'
import { COLORS, TrendChart } from '../components/charts/charts'
import { CapitalRail } from '../components/CapitalRail'
import { useRecordDialog } from '../components/RecordDialog'
import { RiskPanel } from '../components/RiskPanel'
import { CompoundJourney } from '../components/CompoundJourney'
import { CompoundRow } from '../components/CompoundRow'
import { PathComparison } from '../components/PathComparison'
import { EditPlanButton } from '../components/PlanForm'
import { StartCard } from '../components/StartCard'
import { TargetLine } from '../components/TargetCard'
import { Amount, Badge, Button, Card, DataTable, Notice, ProjectionBadge, Row, Stat, pnlTone } from '../components/ui'
import { computeMetrics } from '../domain/analytics'
import { planByDay } from '../domain/dayPlan'
import { longDate, mediumDate, shortDate } from '../domain/dates'
import { capitalProgress, type Milestone } from '../domain/ledger'
import { buildPeriod } from '../domain/periods'
import {
  MIN_DAYS_FOR_PACE,
  RELIABLE_PACE_DAYS,
  forecastGoals,
  paceFromHistory,
  simulate,
  tradingDaysLeft,
  type GoalTime,
} from '../domain/projection'
import { changeOf, percent, plural, roughTime, shareOf, signedUsd, sizeOf, usd, usdRound } from '../lib/format'
import { useAccount } from '../state/account'

function YearEndCard() {
  const { ledger, session, today } = useAccount()
  const { settings } = ledger
  const days = tradingDaysLeft(settings, today, session.day !== null)
  const pace = paceFromHistory(ledger)
  const base = {
    startBalance: ledger.balance,
    peak: ledger.peak,
    pinnedLevel: session.isManual ? session.level : null,
  }
  const plan = simulate({ ...base, settings, days })
  const planYear = simulate({ ...base, settings, days: settings.tradingDaysPerYear })
  const atPace = (length: number) =>
    pace &&
    simulate({
      ...base,
      settings,
      withdrawnPct: pace.withdrawnPct,
      days: length,
      scenario: pace.scenario,
    })
  const paced = atPace(days)
  const pacedYear = atPace(settings.tradingDaysPerYear)
  const year = today.slice(0, 4)

  return (
    <Card
      projection
      title={`Where ${year} could finish`}
      subtitle={`${plural(days, 'trading day')} left, starting from your balance`}
      action={<ProjectionBadge />}
    >
      <dl className="grid gap-5 sm:grid-cols-2">
        <Stat
          size="lg"
          label="At your recorded pace"
          value={paced ? usdRound(paced.final.balance) : '—'}
          hint={
            pace
              ? `${changeOf(paced!.final.balance - ledger.balance, ledger.balance)} from now. ${percent(pace.scenario.winRate, 0)} winning days, averaging ${percent(pace.scenario.winPct, 0)} of target`
              : `Needs ${MIN_DAYS_FOR_PACE} recorded days`
          }
        />
        <Stat
          size="lg"
          label="If every day met its target"
          value={usdRound(plan.final.balance)}
          hint={`${changeOf(plan.final.balance - ledger.balance, ledger.balance)} from now, plus ${usdRound(plan.final.withdrawals)} withdrawn`}
        />
      </dl>
      <dl className="mt-5 border-t pt-1">
        <Row
          label={`Balance after a full year (${settings.tradingDaysPerYear} days), at your pace`}
          value={
            pacedYear ? (
              <Amount pct={changeOf(pacedYear.final.balance - ledger.balance, ledger.balance)}>
                {usdRound(pacedYear.final.balance)}
              </Amount>
            ) : (
              '—'
            )
          }
        />
        <Row
          label="Same period, every target met"
          value={
            <Amount pct={changeOf(planYear.final.balance - ledger.balance, ledger.balance)}>
              {usdRound(planYear.final.balance)}
            </Amount>
          }
        />
      </dl>
      <p className="mt-4 text-sm text-faint">
        Calculated, not guaranteed. <a href="#projections" className="text-muted underline underline-offset-4 hover:text-ink">Change the assumptions</a>
      </p>
    </Card>
  )
}

function GoalDateCard() {
  const { ledger, session, today } = useAccount()
  const { finalGoal } = ledger.settings
  const { days, pace, goals } = forecastGoals(ledger, session, today)
  const goal = goals.at(-1)
  if (!goal) return null
  const byAmount = new Map(goals.map((item) => [item.amount, item]))

  return (
    <Card
      projection
      title={`When you would reach ${usd(finalGoal)} (${changeOf(finalGoal - ledger.balance, ledger.balance)})`}
      subtitle={
        pace
          ? `If your results so far continue (${plural(days, 'recorded day')})`
          : 'If you meet every daily target. It adjusts to your own results as you record them'
      }
      action={<ProjectionBadge />}
    >
      <p className="text-4xl font-semibold tracking-tight sm:text-5xl">
        {goal.estimate ? mediumDate(goal.estimate.date) : 'Not at this pace'}
      </p>
      {goal.estimate && (
        <p className="mt-3 text-muted">
          {plural(goal.estimate.tradingDays, 'trading day')}, {roughTime(goal.estimate.calendarDays)}.
        </p>
      )}
      {pace && (
        <p className="mt-2 text-muted">
          {percent(pace.scenario.winRate, 0)} winning days, averaging {percent(pace.scenario.winPct, 0)} of
          the daily target
          {pace.withdrawnPct !== null && `, with ${percent(pace.withdrawnPct, 0)} of the profit withdrawn`}.
          {!goal.estimate &&
            ' After losses and withdrawals, the account does not grow enough to get there.'}
        </p>
      )}

      <h3 className="mt-6 mb-3 border-t pt-5 font-semibold">Time to each level</h3>
      <DataTable
        caption="Time to each level"
        rows={capitalProgress(ledger).milestones}
        rowKey={(item) => String(item.amount)}
        columns={[
          {
            header: 'Level',
            cell: ({ amount, level, reached }) => (
              <Amount
                below
                pct={
                  <>
                    {usd(amount)}{' '}
                    {!reached && (
                      <span className="block sm:inline">
                        ({changeOf(amount - ledger.balance, ledger.balance)})
                      </span>
                    )}
                  </>
                }
              >
                <span className="font-semibold">{level ? `Level ${level.id}` : 'Goal'}</span>
              </Amount>
            ),
          },
          {
            header: 'Time',
            cell: ({ amount, reached }) =>
              reached ? 'Reached' : <GoalDuration time={byAmount.get(amount)?.estimate} />,
          },
          {
            header: 'Date',
            cell: ({ amount, reached, reachedOn }) => {
              const date = reached ? reachedOn : byAmount.get(amount)?.estimate?.date
              return date ? mediumDate(date) : reached ? 'From the start' : '—'
            },
          },
          ...(pace
            ? [
                {
                  header: 'Every target met from now',
                  cell: ({ amount }: Milestone) => {
                    const time = byAmount.get(amount)?.atPlan
                    return time ? (
                      <Amount below pct={plural(time.tradingDays, 'trading day')}>{mediumDate(time.date)}</Amount>
                    ) : (
                      '—'
                    )
                  },
                },
              ]
            : []),
        ]}
      />
      <p className="mt-4 text-sm text-faint">
        {pace && days < RELIABLE_PACE_DAYS && (
          <span className="text-warn">
            Early estimate: with {plural(days, 'day')} recorded, one result can move these dates a lot.
            They settle after about {RELIABLE_PACE_DAYS} days.{' '}
          </span>
        )}
        Time counts from your next trading day and updates with every result. Calculated, not guaranteed.
      </p>
    </Card>
  )
}

function GoalDuration({ time }: { time: GoalTime | null | undefined }) {
  if (!time) return 'Not at this pace'
  return <Amount below pct={roughTime(time.calendarDays)}>{plural(time.tradingDays, 'trading day')}</Amount>
}

/** What to aim for and where to stop, for today or the next session once today is done. */
function NextSession() {
  const { ledger, session, today, calendarDay } = useAccount()
  const next = planByDay(ledger, today).find((item) => item.isAhead)
  if (!next) return null
  const { targets, level, opening, date, compound } = next
  const isToday = date === calendarDay
  const notStarted = calendarDay < today && ledger.days.length === 0
  return (
    <div className="mt-6 rounded-md border bg-well px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="font-semibold">
          {isToday ? 'Today' : notStarted ? 'First trading day' : session.day ? 'Next trading day' : 'No trading today. Next day'}
          <span className="font-normal text-muted">, {longDate(date)}</span>
        </h2>
        <div className="flex items-center gap-4">
          <a href="#daily" className="text-sm text-muted underline underline-offset-4 hover:text-ink">
            See every day
          </a>
          <EditPlanButton />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-5">
        <Stat size="lg" label="Target" value={usd(targets.grossProfit)} tone="up" hint={`${shareOf(targets.grossProfit, opening)} of the balance`} />
        <Stat size="lg" label="Max loss" value={usd(-targets.maxLoss)} tone="down" hint={`${shareOf(targets.maxLoss, opening)} of the balance`} />
        <Stat
          size="lg"
          label="Compound target"
          value={compound === null ? '—' : usd(compound)}
          hint={compound === null ? 'No compound that day' : `${percent(ledger.settings.compound.dailyPct)}, for reference`}
        />
        <Stat size="lg" label="Withdraw if met" value={usd(targets.withdrawal)} hint={`${shareOf(targets.withdrawal, targets.grossProfit)} of the target`} />
        <Stat size="lg" label="Trades" value={level.tradesPerDay} hint={`${sizeOf(level)} each, Level ${level.id}`} />
      </dl>
    </div>
  )
}

export function Overview() {
  const { ledger, session, today, calendarDay, isDemo, loadDemo } = useAccount()
  const openRecord = useRecordDialog()
  const progress = capitalProgress(ledger)
  const { level, targets, day, nextLevel } = session
  const week = buildPeriod(ledger, 'week', today)
  const month = buildPeriod(ledger, 'month', today)
  const start = ledger.startingBalance
  const opening = day?.opening ?? ledger.balance
  const winnings = computeMetrics(ledger.days).grossProfit
  const { startDate } = ledger.settings
  const isEmpty = ledger.days.length === 0

  const balanceRows = ledger.days.map((item) => ({
    x: item.date,
    balance: item.closing,
    balancePct: changeOf(item.closing - start, start),
  }))
  const references = progress.milestones.map(({ amount, level: unlocked }) => ({
    value: amount,
    label: unlocked ? `Level ${unlocked.id} · ${usd(amount)}` : `Goal · ${usd(amount)}`,
  }))

  return (
    <>
      <section aria-labelledby="balance-label" className="pane-loose">
        <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-6">
          <div className="min-w-0">
            <h1 id="balance-label" className="text-muted">
              Current account balance
            </h1>
            <p className="mt-1 text-[clamp(3rem,11vw,5.75rem)] leading-none font-semibold tracking-[-0.045em]">
              {usd(ledger.balance)}
            </p>
            <p className="mt-3 text-muted">
              Started with {usd(ledger.startingBalance)}.{' '}
              {ledger.netGrowth !== 0 && (
                <span className={ledger.netGrowth > 0 ? 'text-up' : 'text-down'}>
                  {signedUsd(ledger.netGrowth)} ({changeOf(ledger.netGrowth, start)}) net growth after
                  withdrawals.
                </span>
              )}
            </p>
          </div>
          <div className="w-full sm:w-auto sm:text-right">
            <div className="flex items-center gap-2 sm:justify-end">
              <span className="text-2xl font-semibold tracking-tight">Level {level.id}</span>
              <Badge tone="up">Active</Badge>
              {session.isManual && (
                <Badge>
                  <Hand size={13} aria-hidden /> Manual
                </Badge>
              )}
            </div>
            <p className="mt-1 text-muted">
              Up to {plural(level.tradesPerDay, 'trade')} a day, {sizeOf(level)} each
            </p>
            <p className="mt-1 text-muted">
              {progress.next ? (
                <>
                  <span className="font-medium text-ink">{usd(progress.toNext)}</span> to{' '}
                  {usd(progress.next.amount)} ({changeOf(progress.toNext, ledger.balance)}),{' '}
                  {percent(progress.overallPct)} of the way to {usd(ledger.settings.finalGoal)}
                </>
              ) : (
                <span className="text-up">Final goal of {usd(ledger.settings.finalGoal)} reached</span>
              )}
            </p>
          </div>
        </div>

        <NextSession />

        <div className="mt-7">
          <CapitalRail
            ledger={ledger}
            progress={progress}
            forecast={forecastGoals(ledger, session, today)}
          />
        </div>
      </section>

      {nextLevel && (
        <Notice tone="up" icon={<ArrowRight size={17} />}>
          Level {nextLevel.id} applies from the next trading day. Today keeps the Level {level.id}{' '}
          parameters.
        </Notice>
      )}
      {progress.belowCurrent > 0 && !session.isManual && (
        <Notice>
          The balance is {usd(progress.belowCurrent)} below the {usd(progress.current!.amount)}{' '}
          milestone it already reached. Level {level.id} stays active: losing days never change your
          level automatically.
        </Notice>
      )}
      {isEmpty && startDate && <StartCard startDate={startDate} />}
      {isEmpty && !isDemo && !startDate && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="max-w-xl">
              <h2 className="text-lg font-semibold">Your account is ready</h2>
              <p className="mt-1 text-muted">
                Record your first trading day to start tracking. To see the dashboard filled in
                first, load the demo: it is kept apart from your account.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => openRecord()}>
                Record first result
              </Button>
              <Button onClick={loadDemo}>Load demo data</Button>
            </div>
          </div>
        </Card>
      )}

      <GoalDateCard />
      <PathComparison />
      <CompoundJourney />

      <dl className="grid grid-cols-2 gap-x-6 gap-y-6 rounded-card border pane p-5 sm:p-6 lg:grid-cols-4">
        <Stat
          size="lg"
          label="Total net profit"
          value={signedUsd(ledger.netProfit)}
          tone={pnlTone(ledger.netProfit)}
          hint={`${changeOf(ledger.netProfit, start)} on starting capital`}
        />
        <Stat size="lg" label="Total withdrawn" value={usd(ledger.totalWithdrawals)} hint={`${shareOf(ledger.totalWithdrawals, winnings)} of winning-day profit`} />
        <Stat
          size="lg"
          label="Total reinvested"
          value={usd(ledger.totalReinvestment)}
          hint={`${shareOf(ledger.totalReinvestment, winnings)} of winning-day profit`}
        />
        <Stat size="lg" label="Total wealth" value={usd(ledger.totalWealth)} hint={`${shareOf(ledger.totalWealth, start)} of starting capital`} />
      </dl>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card
          title={calendarDay < today ? 'First trading day' : 'Today'}
          subtitle={longDate(today)}
          action={
            <Button onClick={() => openRecord()} className="-my-1">
              {day ? 'Edit result' : 'Record result'}
            </Button>
          }
        >
          <TargetLine
            label={!day ? 'No result recorded yet' : day.grossPnl < 0 ? 'Loss today' : 'Profit achieved'}
            actual={day?.grossPnl ?? 0}
            target={targets.grossProfit}
            signed
            capital={opening}
          />
          <dl className="mt-5 border-t pt-1">
            <Row label="Daily gross profit target" value={<Amount pct={shareOf(targets.grossProfit, opening)}>{usd(targets.grossProfit)}</Amount>} />
            <CompoundRow date={today} />
            <Row label="Withdrawal target" value={<Amount pct={shareOf(targets.withdrawal, opening)}>{usd(targets.withdrawal)}</Amount>} />
            <Row label="Reinvestment target" value={<Amount pct={shareOf(targets.reinvestment, opening)}>{usd(targets.reinvestment)}</Amount>} />
            <Row label="Maximum trades today" value={level.tradesPerDay} />
            <Row label="Size per trade" value={sizeOf(level)} />
          </dl>
        </Card>
        <RiskPanel session={session} multiplier={ledger.settings.maxLossTargets} capital={opening} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Week and month targets" subtitle="Recorded results against the plan">
          <div className="grid gap-7">
            <TargetLine
              label="This week"
              actual={week.pnl}
              target={week.targets.grossProfit}
              capital={week.opening}
              signed
              hint={`${week.days.length} of ${plural(week.plannedDays, 'trading day')} recorded`}
            />
            <TargetLine
              label={`This month`}
              actual={month.pnl}
              target={month.targets.grossProfit}
              capital={month.opening}
              signed
              hint={`${month.days.length} of ${plural(month.plannedDays, 'trading day')} recorded`}
            />
          </div>
        </Card>
        <YearEndCard />
      </div>

      <ChartCard
        title="Account balance"
        subtitle="Closing balance of each recorded day"
        rows={balanceRows}
        rowKey={(row) => row.x}
        columns={[
          { header: 'Date', cell: (row) => shortDate(row.x) },
          { header: 'Closing balance', cell: (row) => <Amount below pct={row.balancePct}>{usd(row.balance)}</Amount> },
        ]}
      >
        <TrendChart
          label="Line chart of the closing account balance over time"
          data={balanceRows}
          series={[{ key: 'balance', name: 'Closing balance', color: COLORS.balance }]}
          formatX={shortDate}
          formatXLong={longDate}
          references={references}
        />
      </ChartCard>
    </>
  )
}
