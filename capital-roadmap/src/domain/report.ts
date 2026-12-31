import { changeOf, leadText, percent, plural, resultText, roughTime, shareOf, signedUsd, sizeOf, usd, usdRound, withdrawnText } from '../lib/format'
import { computeMetrics } from './analytics'
import { comparePaths, type Arrival } from './compare'
import { compoundDays, compoundGoals, compoundPlan, compoundTotals, groupCompound, type CompoundRow } from './compound'
import { longDate, mediumDate, monthName } from './dates'
import { planByDay } from './dayPlan'
import { capitalProgress, currentSession, type Ledger } from './ledger'
import { MICRO, targetsFor } from './levels'
import { cents, percentOf } from './money'
import { listPeriods, type Period, type PeriodKind } from './periods'
import { RELIABLE_PACE_DAYS, forecastGoals, simulate } from './projection'
import { KIND_LABEL, accountNames, firmTotals, moneyDelta, propRoadmap, propSummary, propTotals } from './propFirms'
import type { ISODate, PropFirms, Settings, Workspace } from './types'

export interface ReportTable {
  title?: string
  /** Without a head, the rows are label and value pairs. */
  head?: string[]
  rows: string[][]
  /** Columns of text, aligned left. The first one always is. */
  text?: number[]
}

export interface ReportSection {
  title: string
  intro?: string
  tables: ReportTable[]
  newPage?: boolean
}

export interface Report {
  title: string
  date: string
  isDemo: boolean
  sections: ReportSection[]
}

const METRIC_TEXT = {
  capital: 'funded capital',
  collected: 'collected',
  net: 'net profit',
}

function propSection(book: PropFirms, today: ISODate): ReportSection {
  const summary = propSummary(book)
  const names = accountNames(book.accounts)
  const { invested, collected, net } = summary
  const title = (text: string) => text[0]!.toUpperCase() + text.slice(1)
  return {
    title: 'Prop firms',
    newPage: true,
    intro: 'Separate from your own account. Estimated dates continue your average so far: theoretical, not guaranteed.',
    tables: [
      {
        rows: [
          ['Invested', usd(invested)],
          ['Collected', `${usd(collected)} (${shareOf(collected, invested)} of invested)`],
          ['Net result', `${signedUsd(net)} (${changeOf(net, invested)})`],
          ['Funded now', `${plural(summary.funded.length, 'account')}, ${usd(summary.fundedCapital)}`],
          ['In evaluation', plural(summary.evaluating.length, 'account')],
          ...(summary.decided
            ? [['Evaluations passed', `${summary.passed} of ${summary.decided} (${shareOf(summary.passed, summary.decided, 0)})`]]
            : []),
        ],
      },
      ...(book.steps.length
        ? [
            {
              title: 'Roadmap',
              head: ['Step', 'Goal', 'Now', 'Progress', 'Goal date', 'Reached or estimated'],
              text: [1],
              rows: propRoadmap(book, today).map(({ step, current, pct, reachedOn, estimate }) => {
                const show = (value: number) => (step.metric === 'funded' ? String(value) : usd(value))
                const manual = step.metric === 'manual'
                return [
                  step.title,
                  step.metric === 'manual'
                    ? 'Marked by hand'
                    : step.metric === 'funded'
                      ? plural(step.target, 'funded account')
                      : `${show(step.target)} ${METRIC_TEXT[step.metric]}`,
                  manual ? '-' : show(current),
                  percent(pct, 0),
                  step.dueOn ? mediumDate(step.dueOn) : '-',
                  reachedOn ? `Reached ${mediumDate(reachedOn)}` : estimate ? `Est. ${mediumDate(estimate)}` : '-',
                ]
              }),
            },
          ]
        : []),
      ...(book.accounts.length
        ? [
            {
              title: 'Accounts',
              head: ['Account', 'Status', 'Started', 'Funded', 'Ended', 'Size', 'Result', 'Result %', 'Target', 'Max loss', 'Invested', 'Collected'],
              text: [1],
              rows: book.accounts.map((account) => {
                const own = propTotals(book.money.filter((item) => item.accountId === account.id))
                const date = (value: ISODate | null) => (value ? mediumDate(value) : '-')
                return [
                  names.get(account.id)!,
                  title(account.status),
                  date(account.startedOn),
                  date(account.fundedOn),
                  date(account.endedOn),
                  account.contracts ? plural(account.contracts, account.unit) : '-',
                  signedUsd(account.result),
                  changeOf(account.result, account.size),
                  account.profitTarget ? usd(account.profitTarget) : '-',
                  account.maxLoss ? usd(-account.maxLoss) : '-',
                  usd(own.invested),
                  usd(own.collected),
                ]
              }),
            },
            {
              title: 'By firm',
              head: ['Firm', 'Accounts', 'Funded', 'Invested', 'Collected', 'Net', 'Net %'],
              rows: firmTotals(book).map((row) => [
                row.firm,
                String(row.accounts),
                String(row.funded),
                usd(row.invested),
                usd(row.collected),
                signedUsd(row.net),
                changeOf(row.net, row.invested),
              ]),
            },
          ]
        : []),
      ...(book.money.length
        ? [
            {
              title: 'Costs and payouts',
              head: ['Date', 'Type', 'Account', 'Amount', 'Note'],
              text: [1, 2, 4],
              rows: book.money
                .toSorted((a, b) => a.date.localeCompare(b.date))
                .map((item) => [
                  mediumDate(item.date),
                  KIND_LABEL[item.kind],
                  item.accountId ? names.get(item.accountId)! : '-',
                  signedUsd(moneyDelta(item)),
                  item.note,
                ]),
            },
          ]
        : []),
    ],
  }
}

const money = (value: number) => usd(cents(value))

/** Everything the app knows about the account, laid out for paper. */
export function buildReport(
  workspace: Workspace,
  ledger: Ledger,
  today: ISODate,
  isDemo: boolean,
  /** Date printed on the report; `today` may be a first trading day still ahead. */
  printedOn: ISODate = today,
): Report {
  const { settings } = ledger
  const book = workspace.propFirms
  const session = currentSession(ledger, today)
  const progress = capitalProgress(ledger)
  const forecast = forecastGoals(ledger, session, today)
  const metrics = computeMetrics(ledger.days)
  const goals = new Map(forecast.goals.map((goal) => [goal.amount, goal]))
  const plan = simulate({
    settings,
    startBalance: settings.startingBalance,
    days: settings.tradingDaysPerYear,
  })
  const count = ledger.days.length
  const start = ledger.startingBalance
  const pair = (amount: string, pct: string) => `${amount} (${pct})`

  const summary: ReportSection = {
    title: 'Account summary',
    intro: 'Percentages compare with the starting capital unless noted.',
    tables: [
      {
        rows: [
          ['Current balance', pair(usd(ledger.balance), changeOf(ledger.balance - start, start))],
          ...(settings.startDate ? [['Start date', longDate(settings.startDate)]] : []),
          ['Starting balance', usd(ledger.startingBalance)],
          ['Active level', `Level ${session.level.id}${session.isManual ? ' (set by hand)' : ''}`],
          [
            'Next milestone',
            progress.next ? `${usd(progress.next.amount)} (${usd(progress.toNext)} to go, ${changeOf(progress.toNext, ledger.balance)})` : 'Final goal reached',
          ],
          ['Progress to the final goal', percent(progress.overallPct)],
          ['Total net profit', pair(signedUsd(ledger.netProfit), changeOf(ledger.netProfit, start))],
          ['Total withdrawn', pair(usd(ledger.totalWithdrawals), shareOf(ledger.totalWithdrawals, start))],
          ['Total reinvested', pair(usd(ledger.totalReinvestment), shareOf(ledger.totalReinvestment, start))],
          ['Net growth after withdrawals', pair(signedUsd(ledger.netGrowth), changeOf(ledger.netGrowth, start))],
          ['Total wealth (balance + withdrawals)', pair(usd(ledger.totalWealth), shareOf(ledger.totalWealth, start))],
          ['Recorded days', String(count)],
          ...(count
            ? [
                ['Winning / losing days', `${metrics.winningDays} / ${metrics.losingDays}`],
                ['Win rate', percent(metrics.winRate)],
                ['Average day', pair(signedUsd(metrics.averageDay), changeOf(metrics.averageDay, start))],
                ['Average winning day', pair(usd(metrics.averageWin), shareOf(metrics.averageWin, start))],
                ['Average losing day', pair(usd(-metrics.averageLoss), shareOf(-metrics.averageLoss, start))],
                [
                  'Profit factor',
                  metrics.profitFactor === null ? 'No losing days yet' : metrics.profitFactor.toFixed(2),
                ],
                ['Maximum drawdown', pair(usd(-metrics.maxDrawdown), `${percent(metrics.maxDrawdownPct)} from peak`)],
              ]
            : []),
        ],
      },
    ],
  }

  const comparison = comparePaths(ledger, today)
  const roadmap: ReportSection = {
    title: 'Capital roadmap and dates',
    intro: forecast.pace
      ? `Estimated dates assume your results so far continue (${plural(count, 'recorded day')}). They are theoretical, not guaranteed.${count < RELIABLE_PACE_DAYS ? ` Early estimate: it settles after about ${RELIABLE_PACE_DAYS} days.` : ''}`
      : 'Estimated dates assume every daily target is met. Once you record results, they follow your own trading. Theoretical, not guaranteed.',
    tables: [
      {
        head: ['Milestone', 'Growth', 'Unlocks', 'Status', 'Estimated date', 'Time', 'If every target is met'],
        text: [2, 3],
        rows: progress.milestones.map(({ amount, level, reached, reachedOn }) => {
          const goal = goals.get(amount)
          return [
            usd(amount),
            changeOf(amount - start, start),
            level ? `Level ${level.id}` : 'Final goal',
            reached ? 'Reached' : 'Pending',
            reached
              ? reachedOn
                ? mediumDate(reachedOn)
                : 'Starting capital'
              : goal?.estimate
                ? mediumDate(goal.estimate.date)
                : 'Not at this pace',
            goal?.estimate
              ? `${plural(goal.estimate.tradingDays, 'trading day')}, ${roughTime(goal.estimate.calendarDays)}`
              : '-',
            goal?.atPlan ? `${mediumDate(goal.atPlan.date)} (${plural(goal.atPlan.tradingDays, 'trading day')})` : '-',
          ]
        }),
      },
      {
        title: `Your plan and the compound (from ${usd(settings.compound.startBalance)}), if every target is met. Your plan counts from ${mediumDate(comparison.planFrom.date)}, with ${usd(comparison.planFrom.balance)}`,
        head: ['Level', 'Balance', 'Your plan', 'Trading days', 'Compound', 'Trading days', 'First', 'Your results'],
        rows: comparison.levels.map((item) => {
          const cells = (arrival: Arrival) =>
            arrival.kind === 'start'
              ? ['From the start', '-']
              : arrival.kind === 'never'
                ? ['Not in 2027', '-']
                : [mediumDate(arrival.date), String(arrival.days)]
          return [item.name, usd(item.amount), ...cells(item.plan), ...cells(item.compound), leadText(item), resultText(item.results)]
        }),
      },
      {
        title: `Both on ${mediumDate(comparison.end.date)}, if every target is met`,
        head: ['Path', 'Left in the account', 'Taken out', 'Both together'],
        rows: [
          ...(comparison.end.plan ? [['Your plan', comparison.end.plan] as const] : []),
          ['Compound', comparison.end.compound] as const,
        ].map(([name, end]) => [name, usd(end.balance), usd(end.takenOut), usd(cents(end.balance + end.takenOut))]),
      },
      {
        title: 'Daily parameters of each level (% of its threshold)',
        head: ['Level', 'From', 'Trades', 'Size', 'Gross profit', 'Reinvested', 'Withdraw', 'Reinvest', 'Max loss'],
        rows: settings.levels.map((level) => {
          const targets = targetsFor(level, settings)
          return [
            `Level ${level.id}`,
            usd(level.threshold),
            String(level.tradesPerDay),
            sizeOf(level),
            pair(usd(targets.grossProfit), shareOf(targets.grossProfit, level.threshold)),
            percent(level.reinvestPct),
            pair(usd(targets.withdrawal), shareOf(targets.withdrawal, level.threshold)),
            pair(usd(targets.reinvestment), shareOf(targets.reinvestment, level.threshold)),
            pair(usd(-targets.maxLoss), shareOf(-targets.maxLoss, level.threshold)),
          ]
        }),
      },
    ],
  }

  const daily: ReportSection = {
    title: 'Daily results',
    intro: count
      ? 'P&L % compares with the balance the day opened with. Growth compares the closing balance with the starting capital.'
      : 'No results recorded yet.',
    tables: count
      ? [
          {
            head: ['Date', 'Level', 'Target', 'Max loss', 'P&L', 'P&L %', 'Withdrawn', 'Reinvested', 'Limit used', 'Balance', 'Growth', 'Note'],
            text: [11],
            rows: ledger.days.map((day) => [
              mediumDate(day.date),
              String(day.level.id),
              usd(day.targets.grossProfit),
              usd(-day.targets.maxLoss),
              signedUsd(day.grossPnl),
              changeOf(day.grossPnl, day.opening),
              usd(day.withdrawal),
              usd(day.reinvestment),
              percent(percentOf(day.loss, day.targets.maxLoss), 0),
              usd(day.closing),
              changeOf(day.closing - start, start),
              day.record.note,
            ]),
          },
        ]
      : [],
  }

  const dayPlan = planByDay(ledger, today)
  const ahead: ReportSection = {
    title: 'Target and max loss, day by day',
    intro:
      'Trading days ahead, assuming every target is met: theoretical, not guaranteed. Percentages compare with the balance each day opens with; growth, with the starting capital. Compound is what the compound table earns that day, for reference.',
    tables: [
      {
        head: ['Day', 'Level', 'Trades', 'Size', 'Target', 'Target %', 'Max loss', 'Max loss %', 'Compound', 'Balance if met', 'Growth'],
        rows: dayPlan
          .filter((item) => item.isAhead)
          .map(({ date, level, targets, opening, closing, compound }) => [
            longDate(date),
            String(level.id),
            String(level.tradesPerDay),
            sizeOf(level),
            usd(targets.grossProfit),
            shareOf(targets.grossProfit, opening),
            usd(-targets.maxLoss),
            shareOf(-targets.maxLoss, opening),
            compound === null ? '—' : usd(compound),
            usd(closing!),
            changeOf(closing! - start, start),
          ]),
      },
    ],
  }

  const periodTable = (kind: PeriodKind, title: string): ReportTable => ({
    title,
    head: [kind === 'week' ? 'Week' : 'Month', 'Days', 'Target', '% of target', 'P&L', 'P&L %', 'Withdrawn', 'Reinvested', 'Losses', 'Balance', 'Growth'],
    rows: listPeriods(ledger, kind, today).map((period: Period) => [
      kind === 'week' ? `${mediumDate(period.start)} - ${mediumDate(period.end)}` : period.label,
      `${period.days.length}/${period.plannedDays}`,
      usd(period.targets.grossProfit),
      percent(period.achievedPct, 0),
      signedUsd(period.pnl),
      changeOf(period.pnl, period.opening),
      usd(period.withdrawals),
      usd(period.reinvestment),
      usd(-period.losses),
      usd(period.closing),
      changeOf(period.closing - start, start),
    ]),
  })

  const changes: ReportTable[] = [
    ...(workspace.adjustments.length
      ? [
          {
            title: 'Balance adjustments',
            head: ['Date', 'Amount', 'Note'],
            text: [2],
            rows: workspace.adjustments.map((item) => [mediumDate(item.date), signedUsd(item.amount), item.note]),
          },
        ]
      : []),
    ...(workspace.levelOverrides.length
      ? [
          {
            title: 'Level choices made by hand',
            head: ['From', 'Level'],
            text: [1],
            rows: workspace.levelOverrides.map((item) => [
              mediumDate(item.from),
              item.levelId === null ? 'Automatic' : `Level ${item.levelId}`,
            ]),
          },
        ]
      : []),
  ]

  return {
    title: 'Trading Capital Roadmap',
    date: mediumDate(printedOn),
    isDemo,
    sections: [
      summary,
      roadmap,
      ahead,
      daily,
      {
        title: 'Weekly and monthly results',
        tables: [periodTable('week', 'By week'), periodTable('month', 'By month')],
      },
      {
        title: 'Settings and yearly projection',
        intro: `The projection assumes ${plural(settings.tradingDaysPerYear, 'trading day')} from ${usd(settings.startingBalance)} with every target met and no losing days: a ceiling, not a forecast.`,
        tables: [
          {
            title: 'Projection',
            rows: [
              ['Final balance', pair(usdRound(plan.final.balance), changeOf(plan.final.balance - settings.startingBalance, settings.startingBalance))],
              ['Withdrawals', pair(usdRound(plan.final.withdrawals), shareOf(plan.final.withdrawals, settings.startingBalance))],
              ['Profit before withdrawals', pair(usdRound(plan.final.profit), changeOf(plan.final.profit, settings.startingBalance))],
              ['Total wealth', pair(usdRound(plan.wealth), changeOf(plan.wealth - settings.startingBalance, settings.startingBalance))],
            ],
          },
          {
            title: 'Settings',
            rows: [
              ['Profit per trade, per mini', usd(settings.profitPerTradePerMini)],
              ['Profit per trade, per micro', usd(cents(settings.profitPerTradePerMini * MICRO))],
              ['Withdrawal', withdrawnText(settings.levels)],
              ['Maximum daily loss', settings.maxLossTargets === 1 ? 'One gross profit target' : `Gross profit target x ${settings.maxLossTargets}`],
              [
                'Trading days a week / month / year',
                `${settings.tradingDaysPerWeek} / ${settings.tradingDaysPerMonth} / ${settings.tradingDaysPerYear}`,
              ],
              ['Final goal', usd(settings.finalGoal)],
            ],
          },
          ...changes,
        ],
      },
      ...(book.accounts.length || book.money.length || book.steps.length ? [propSection(book, printedOn)] : []),
      compoundSection(settings, progress.milestones.map((item) => item.amount), (amount) => {
        if (amount <= comparison.planFrom.balance) return 'From the start'
        const day = comparison.plan.find((item) => item.closing! >= amount)
        return day ? mediumDate(day.date) : '—'
      }),
    ],
  }
}

const GOAL_STEP = 10_000

function compoundSection(
  settings: Settings,
  milestones: number[],
  /** The day the account's own plan reaches an amount, as text. */
  inPlan: (amount: number) => string,
): ReportSection {
  const plan = compoundPlan(settings.compound)
  const days = compoundDays(plan)
  const totals = compoundTotals(days)
  const grown = (balance: number) => changeOf(balance - plan.startBalance, plan.startBalance)
  const amounts = (row: CompoundRow) => [
    money(row.earnings),
    shareOf(row.earnings, row.balance - row.reinvested, 2),
    money(row.reinvested),
    money(row.cashOut),
    money(row.accumulated),
    money(row.balance),
    grown(row.balance),
  ]
  const head = ['Earnings', 'Gain %', `Reinvested (${plan.reinvestPct}%)`, 'Cash out', 'Total reinvested', 'Balance', 'Growth']
  return {
    title: 'Compound',
    newPage: true,
    intro: `${usd(plan.startBalance)} growing ${percent(plan.dailyPct)} every trading day from ${mediumDate(days[0]!.date)} to ${mediumDate(days.at(-1)!.date)}, with ${percent(plan.reinvestPct)} reinvested. Theoretical: it assumes no losing days and is separate from your account. Gain % compares with the opening balance of that day, week or month; growth, with the starting capital.`,
    tables: [
      {
        rows: [
          ['Final balance', `${usd(days.at(-1)!.balance)} (${grown(days.at(-1)!.balance)})`],
          ['Total earnings', `${usd(totals.earnings)} (${shareOf(totals.earnings, plan.startBalance)})`],
          ['Total reinvested', `${usd(totals.reinvested)} (${shareOf(totals.reinvested, totals.earnings)} of earnings)`],
          ['Total cash out', `${usd(totals.cashOut)} (${shareOf(totals.cashOut, totals.earnings)} of earnings)`],
          ...milestones.flatMap((amount) => {
            const reached = amount > plan.startBalance && days.find((row) => row.balance >= amount)
            return reached
              ? [[`Reaches ${usd(amount)} (${grown(amount)})`, `${mediumDate(reached.date)} (trading day ${reached.day})`]]
              : []
          }),
        ],
      },
      {
        title: `Every ${usd(GOAL_STEP)}, to the end of 2027`,
        head: ['Balance', 'Growth', 'Trading days', 'Compound reaches it', 'Target that day', 'Your plan, targets met'],
        rows: compoundGoals(days, plan.startBalance, GOAL_STEP, [settings.finalGoal]).map(
          ({ amount, row }) => [
            usd(amount),
            grown(amount),
            row ? String(row.day) : '—',
            row ? mediumDate(row.date) : 'Not in 2027',
            row ? money(row.earnings) : '—',
            inPlan(amount),
          ],
        ),
      },
      {
        title: 'By month',
        head: ['Month', ...head],
        rows: groupCompound(days, 'month').map((row) => [monthName(row.date), ...amounts(row)]),
      },
      {
        title: 'By week',
        head: ['Week ending', ...head],
        rows: groupCompound(days, 'week').map((row) => [mediumDate(row.date), ...amounts(row)]),
      },
      {
        title: 'By day',
        head: ['Date', 'Day', ...head],
        rows: days.map((row) => [mediumDate(row.date), String(row.day), ...amounts(row)]),
      },
    ],
  }
}
