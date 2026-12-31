import { describe, expect, it } from 'vitest'
import { niceScale } from '../src/components/charts/scale'
import { computeMetrics, daysInRange, groupPnl, presetRange } from '../src/domain/analytics'
import { endOfMonth, isISODate, startOfWeek } from '../src/domain/dates'
import { DEFAULT_SETTINGS, emptyWorkspace } from '../src/domain/defaults'
import { createDemoWorkspace } from '../src/domain/demo'
import { buildLedger, capitalProgress, currentSession } from '../src/domain/ledger'
import { targetsFor } from '../src/domain/levels'
import { parseMoney } from '../src/domain/money'
import { buildPeriod, listPeriods } from '../src/domain/periods'
import {
  dateOfTradingDay,
  forecastGoals,
  paceFromHistory,
  simulate,
  tradingDaysLeft,
  tradingFrequency,
} from '../src/domain/projection'
import { riskStatus } from '../src/domain/risk'
import { parseWorkspace, validateSettings } from '../src/domain/validation'
import { record, weekdays, withRecords } from './helpers'

const levels = DEFAULT_SETTINGS.levels

describe('trading levels', () => {
  it.each([
    [1, 1200, 600, 600, 1200],
    [2, 1600, 800, 800, 1600],
    [3, 2000, 1000, 1000, 2000],
    [4, 4000, 2000, 2000, 4000],
  ])('level %i targets match the specification', (id, grossProfit, withdrawal, reinvestment, maxLoss) => {
    expect(targetsFor(levels[id - 1]!, DEFAULT_SETTINGS)).toEqual({
      grossProfit,
      withdrawal,
      reinvestment,
      maxLoss,
    })
  })

  it('activates a new level on the next trading day, never retroactively', () => {
    const ledger = buildLedger(
      withRecords(
        record('2026-03-02', 12_000, 1_000), // 31,000 at the close
        record('2026-03-03', 1_600, 800),
      ),
    )
    expect(ledger.days.map((day) => day.level.id)).toEqual([1, 2])
    const session = currentSession(buildLedger(withRecords(record('2026-03-02', 12_000, 1_000))), '2026-03-02')
    expect(session.level.id).toBe(1)
    expect(session.nextLevel?.id).toBe(2)
  })

  it('activates exactly at each threshold and keeps Level 4 at $80,000 and beyond', () => {
    const levelWith = (startingBalance: number) =>
      currentSession(
        buildLedger({ ...emptyWorkspace(), settings: { ...DEFAULT_SETTINGS, startingBalance } }),
        '2026-03-02',
      ).level.id
    expect([20_000, 29_999.99, 30_000, 39_999, 40_000, 50_000, 80_000, 200_000].map(levelWith)).toEqual([
      1, 1, 2, 2, 3, 4, 4, 4,
    ])
  })

  it('does not step down after a losing day', () => {
    const ledger = buildLedger(
      withRecords(record('2026-03-02', 10_000), record('2026-03-03', -1_600)),
    )
    expect(ledger.balance).toBe(28_400)
    expect(currentSession(ledger, '2026-03-04').level.id).toBe(2)
    expect(capitalProgress(ledger)).toMatchObject({ toNext: 11_600, belowCurrent: 1_600 })
  })

  it('applies a manual level only from its date, and returns to automatic', () => {
    const workspace = withRecords(record('2026-03-02', 100), record('2026-03-03', 100), record('2026-03-04', 100))
    workspace.levelOverrides = [
      { from: '2026-03-03', levelId: 4 },
      { from: '2026-03-04', levelId: null },
    ]
    expect(buildLedger(workspace).days.map((day) => day.level.id)).toEqual([1, 4, 1])
  })
})

describe('accounting', () => {
  it('closing = opening + P&L − withdrawal, with reinvestment counted once', () => {
    const [day] = buildLedger(withRecords(record('2026-03-02', 1_200, 600))).days
    expect(day).toMatchObject({ opening: 20_000, reinvestment: 600, closing: 20_600, loss: 0 })
  })

  it('records a loss as a loss, not as negative reinvestment', () => {
    const ledger = buildLedger(withRecords(record('2026-03-02', 1_200, 600), record('2026-03-03', -500)))
    expect(ledger.days[1]).toMatchObject({ reinvestment: 0, withdrawal: 0, loss: 500, closing: 20_100 })
    expect(ledger).toMatchObject({
      netProfit: 700,
      totalWithdrawals: 600,
      totalReinvestment: 600,
      netGrowth: 100,
      totalWealth: 20_700,
    })
  })

  it('never counts more reinvestment than the profit when withdrawing more than it', () => {
    const ledger = buildLedger(withRecords(record('2026-03-02', 500, 900)))
    expect(ledger.days[0]).toMatchObject({ reinvestment: 0, closing: 19_600 })
  })

  it('keeps cents exact over many days', () => {
    const dates = weekdays('2026-01-01', 200)
    const ledger = buildLedger(withRecords(...dates.map((date) => record(date, 0.1))))
    expect(ledger.balance).toBe(20_020)
  })

  it('recalculates every later day when an old record changes, whatever the input order', () => {
    const later = record('2026-03-03', 100)
    expect(buildLedger(withRecords(later, record('2026-03-02', 1_000))).days[1]!.opening).toBe(21_000)
    expect(buildLedger(withRecords(later, record('2026-03-02', -1_000))).days[1]!.opening).toBe(19_000)
  })

  it('keeps adjustments out of profit and out of closing balances', () => {
    const workspace = withRecords(record('2026-03-02', 1_000, 500), record('2026-03-03', 100))
    workspace.adjustments = [{ id: 'a', date: '2026-03-02', amount: 250, note: '' }]
    const ledger = buildLedger(workspace)
    expect(ledger.days.map((day) => [day.opening, day.closing])).toEqual([
      [20_000, 20_500],
      [20_750, 20_850],
    ])
    expect(ledger).toMatchObject({ netProfit: 1_100, netGrowth: 600, totalAdjustments: 250 })
  })

  it('does not lock a level reached only by a corrected starting balance', () => {
    const workspace = emptyWorkspace()
    workspace.settings.startingBalance = 50_000
    workspace.adjustments = [{ id: 'a', date: '2026-03-01', amount: -30_000, note: '' }]
    expect(currentSession(buildLedger(workspace), '2026-03-02').level.id).toBe(1)
  })
})

describe('daily risk', () => {
  it.each([
    [0, 'clear', 1200],
    [500, 'clear', 1200],
    [-899, 'normal', 301],
    [-900, 'warning', 300],
    [-1079, 'warning', 121],
    [-1080, 'critical', 120],
    [-1200, 'breached', 0],
    [-1500, 'breached', 0],
  ])('P&L %i is %s with %i left', (pnl, state, remaining) => {
    expect(riskStatus(pnl, 1_200)).toMatchObject({ state, remaining })
  })
  it('reports the excess and tolerates a zero limit', () => {
    expect(riskStatus(-1_500, 1_200)).toMatchObject({ excess: 300, consumedPct: 125 })
    expect(riskStatus(-1, 0).state).toBe('breached')
    expect(riskStatus(0, 0).state).toBe('clear')
  })
})

describe('weekly and monthly aggregation', () => {
  const atLevel = (startingBalance: number) =>
    buildLedger({ ...emptyWorkspace(), settings: { ...DEFAULT_SETTINGS, startingBalance } })

  it('matches the specified Level 1 and Level 4 targets', () => {
    const week = (balance: number) => buildPeriod(atLevel(balance), 'week', '2026-03-04').targets
    const month = (balance: number) => buildPeriod(atLevel(balance), 'month', '2026-03-04').targets
    expect(week(20_000)).toEqual({ grossProfit: 6_000, withdrawal: 3_000, reinvestment: 3_000, maxLoss: 6_000 })
    expect(week(50_000)).toEqual({ grossProfit: 20_000, withdrawal: 10_000, reinvestment: 10_000, maxLoss: 20_000 })
    expect(month(20_000)).toEqual({ grossProfit: 24_000, withdrawal: 12_000, reinvestment: 12_000, maxLoss: 24_000 })
    expect(month(50_000)).toEqual({ grossProfit: 80_000, withdrawal: 40_000, reinvestment: 40_000, maxLoss: 80_000 })
  })

  it('adds up each day at its own level when the level changes mid-week', () => {
    const ledger = buildLedger(
      withRecords(
        record('2026-03-02', 1_200, 600), // L1
        record('2026-03-03', 9_400), // L1, closes at 30,000
        record('2026-03-04', -400), // L2
      ),
    )
    const week = buildPeriod(ledger, 'week', '2026-03-04')
    // 2 × 1,200 + 1 × 1,600 recorded, then 2 open days × 1,600
    expect(week.targets.grossProfit).toBe(7_200)
    expect(week.targetToDate).toBe(4_000)
    expect(week).toMatchObject({
      pnl: 10_200,
      losses: 400,
      withdrawals: 600,
      reinvestment: 10_000,
      opening: 20_000,
      closing: 29_600,
      netGrowth: 9_600,
    })
    expect(week.slices.map((s) => [s.level.id, s.recorded, s.open])).toEqual([[1, 2, 0], [2, 1, 2]])
  })

  it('does not let a later level change a past period', () => {
    const base = withRecords(record('2026-02-23', 1_200, 600))
    const before = buildPeriod(buildLedger(base), 'week', '2026-02-23').targets
    base.records.push(record('2026-03-02', 30_000))
    base.records.push(record('2026-03-03', 100))
    expect(buildPeriod(buildLedger(base), 'week', '2026-02-23').targets).toEqual(before)
  })

  it('separates months and lists the current one even when empty', () => {
    const ledger = buildLedger(withRecords(record('2026-02-27', 500), record('2026-03-02', -200)))
    const months = listPeriods(ledger, 'month', '2026-04-10')
    expect(months.map((m) => [m.start, m.pnl, m.closing])).toEqual([
      ['2026-02-01', 500, 20_500],
      ['2026-03-01', -200, 20_300],
      ['2026-04-01', 0, 20_300],
    ])
  })
})

describe('analytics', () => {
  const ledger = buildLedger(
    withRecords(
      record('2026-02-26', 1_000, 500),
      record('2026-02-27', -300),
      record('2026-03-02', -500),
      record('2026-03-03', 600, 300),
      record('2026-03-04', 0),
    ),
  )
  it('computes the summary metrics', () => {
    expect(computeMetrics(ledger.days)).toMatchObject({
      netProfit: 800,
      grossProfit: 1_600,
      grossLoss: 800,
      profitFactor: 2,
      winningDays: 2,
      losingDays: 2,
      flatDays: 1,
      winRate: 40,
      averageDay: 160,
      averageWin: 800,
      averageLoss: 400,
      maxDrawdown: 800,
    })
  })
  it('ignores withdrawals in the drawdown', () => {
    const days = buildLedger(withRecords(record('2026-03-02', 1_000, 1_000), record('2026-03-03', 10, 10))).days
    expect(computeMetrics(days).maxDrawdown).toBe(0)
  })
  it('has no profit factor without losing days', () => {
    expect(computeMetrics([]).profitFactor).toBeNull()
  })
  it('filters by range', () => {
    const count = (preset: 'all' | '7d' | 'month' | 'prev-month' | 'year') =>
      daysInRange(ledger, presetRange(preset, '2026-03-05')).length
    expect([count('all'), count('7d'), count('month'), count('prev-month'), count('year')]).toEqual([5, 4, 3, 2, 5])
    expect(groupPnl(ledger.days, 'week').map((w) => w.pnl)).toEqual([700, 100])
    expect(presetRange('prev-month', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' })
  })
})

describe('projection', () => {
  const plan = simulate({ settings: DEFAULT_SETTINGS, startBalance: 20_000, days: 242 })

  it('follows the level progression', () => {
    // 17 × 600, then 13 × 800, then 10 × 1,000, then 15 × 2,000
    expect(plan.milestones.map((m) => m.day)).toEqual([0, 17, 30, 40, 55])
    expect([17, 30, 40, 55].map((day) => plan.points[day]!.balance)).toEqual([30_200, 40_600, 50_600, 80_600])
  })
  it('ends the year with consistent totals', () => {
    expect(plan.final).toMatchObject({ balance: 454_600, withdrawals: 434_600, profit: 869_200 })
    expect(plan.wealth).toBe(889_200)
    expect(plan.wealth).toBe(20_000 + plan.final.profit)
  })
  it('includes losing days without withdrawals', () => {
    const half = simulate({
      settings: DEFAULT_SETTINGS,
      startBalance: 20_000,
      days: 10,
      scenario: { winRate: 50, winPct: 100, lossPct: 50 },
    })
    expect(half).toMatchObject({ winningDays: 5, losingDays: 5 })
    expect(half.final).toMatchObject({ profit: 3_000, withdrawals: 3_000, balance: 20_000 })
  })
  it('stops at zero instead of projecting a negative account', () => {
    const ruin = simulate({
      settings: DEFAULT_SETTINGS,
      startBalance: 20_000,
      days: 242,
      scenario: { winRate: 0, winPct: 100, lossPct: 100 },
    })
    expect(ruin.final.balance).toBe(0)
    expect(ruin.depletedOn).toBe(17)
    expect(ruin.milestones.at(-1)!.day).toBeNull()
  })
  it('prorates the trading days left in the year', () => {
    expect(tradingDaysLeft(DEFAULT_SETTINGS, '2026-01-01', false)).toBe(242)
    expect(tradingDaysLeft(DEFAULT_SETTINGS, '2026-12-31', true)).toBe(0)
  })
  it('derives the pace from real results only after enough days', () => {
    const dates = weekdays('2026-03-02', 5)
    const short = buildLedger(withRecords(...dates.slice(0, 4).map((d) => record(d, 600, 300))))
    expect(paceFromHistory(short)).toBeNull()
    const full = buildLedger(
      withRecords(...dates.map((d, i) => (i === 2 ? record(d, -600) : record(d, 600, 300)))),
    )
    expect(paceFromHistory(full)).toMatchObject({
      withdrawnPct: 50,
      scenario: { winRate: 80, winPct: 50, lossPct: 50 },
    })
  })
})

describe('goal dates', () => {
  const forecast = (records: ReturnType<typeof record>[], today: string) => {
    const ledger = buildLedger(withRecords(...records))
    return forecastGoals(ledger, currentSession(ledger, today), today)
  }

  it('gives only the plan date before any result', () => {
    const { pace, goals } = forecast([], '2026-03-02')
    expect(pace).toBeNull()
    expect(goals.map((goal) => goal.amount)).toEqual([30_000, 40_000, 50_000, 80_000])
    expect(goals.every((goal) => goal.atPace === null)).toBe(true)
    // 55 weekdays, today included
    expect(goals.at(-1)!.atPlan?.date).toBe('2026-05-15')
  })
  it('times each level by the plan first, and by the results once there are some', () => {
    const before = forecast([], '2026-03-02').goals
    expect(before.map((goal) => goal.estimate)).toEqual(before.map((goal) => goal.atPlan))
    expect(before.at(-1)!.estimate).toEqual({ date: '2026-05-15', tradingDays: 55, calendarDays: 75 })

    // The same day recorded better, as planned and worse moves the estimate accordingly.
    const [strong, exact, weak] = [2400, 1200, 600].map(
      (profit) => forecast([record('2026-03-02', profit, profit / 2)], '2026-03-02').goals.at(-1)!.estimate!,
    )
    expect(exact!).toEqual({ date: '2026-05-15', tradingDays: 54, calendarDays: 74 })
    expect(strong!.tradingDays).toBeLessThan(exact!.tradingDays)
    expect(weak!.tradingDays).toBeGreaterThan(exact!.tradingDays)

    const losing = forecast([record('2026-03-02', -600)], '2026-03-02').goals[0]!
    expect(losing.estimate).toBeNull()
    expect(losing.atPlan).not.toBeNull()
  })
  it('matches the plan when results match the targets', () => {
    const { goals } = forecast([record('2026-03-02', 1200, 600)], '2026-03-02')
    for (const goal of goals) expect(goal.atPace).toEqual(goal.atPlan)
  })
  it('comes later with weaker results, in milestone order', () => {
    const dates = weekdays('2026-03-02', 5)
    const { goals } = forecast(
      dates.map((d, i) => (i === 2 ? record(d, -300) : record(d, 900, 450))),
      dates.at(-1)!,
    )
    const paced = goals.map((goal) => goal.atPace!.date)
    expect(paced).toEqual([...paced].sort())
    expect(paced.at(-1)! > goals.at(-1)!.atPlan!.date).toBe(true)
  })
  it('gives no date when the account does not grow', () => {
    const { pace, goals } = forecast(
      [record('2026-03-02', 600, 300), record('2026-03-03', -600)],
      '2026-03-03',
    )
    expect(pace).not.toBeNull()
    expect(goals.every((goal) => goal.atPace === null)).toBe(true)
  })
  it('drops milestones already reached', () => {
    expect(forecast([record('2026-03-02', 70_000)], '2026-03-02').goals).toEqual([])
    expect(forecast([record('2026-03-02', 11_000)], '2026-03-02').goals[0]!.amount).toBe(40_000)
  })
  it('uses the real trading frequency only once there is enough history', () => {
    const at = (today: string) =>
      tradingFrequency(buildLedger(withRecords(record('2026-03-02', 600), record('2026-03-03', 600))), today)
    expect(at('2026-03-20')).toBeCloseTo(242 / 365)
    expect(at('2026-04-10')).toBeCloseTo(2 / 40)
  })
  it('counts today while it has no result and skips weekends', () => {
    expect(dateOfTradingDay(1, 1, '2026-03-02', false, 5)).toBe('2026-03-02')
    expect(dateOfTradingDay(1, 1, '2026-03-02', true, 5)).toBe('2026-03-03')
    expect(dateOfTradingDay(1, 1, '2026-03-06', true, 5)).toBe('2026-03-09')
    expect(dateOfTradingDay(2, 1, '2026-03-06', true, 5)).toBe('2026-03-09')
    expect(dateOfTradingDay(1, 1, '2026-03-06', true, 7)).toBe('2026-03-07')
  })
})

describe('inputs', () => {
  it('parses money and rejects ambiguous formats', () => {
    expect(['1200', '$1,200.50', '-$300', '(300)', '−45', '.5'].map(parseMoney)).toEqual([1200, 1200.5, -300, -300, -45, 0.5])
    expect(['', 'abc', '1.200,50', '12,00', '--5', '1e5'].map(parseMoney)).toEqual([null, null, null, null, null, null])
  })
  it('handles calendar edges', () => {
    expect(startOfWeek('2026-03-01')).toBe('2026-02-23') // Sunday belongs to the week before
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29')
    expect(isISODate('2026-02-30')).toBe(false)
  })
  it('accepts the default settings and explains broken ones', () => {
    expect(validateSettings(DEFAULT_SETTINGS)).toEqual({})
    const broken = structuredClone(DEFAULT_SETTINGS)
    broken.levels[1]!.threshold = 20_000
    broken.levels[2]!.reinvestPct = 120
    broken.finalGoal = 50_000
    expect(Object.keys(validateSettings(broken)).sort()).toEqual(['finalGoal', 'levels.1.threshold', 'levels.2.reinvestPct'])
  })
  it('rejects damaged workspaces', () => {
    const workspace = withRecords(record('2026-03-02', -100, 50))
    expect(parseWorkspace(workspace).ok).toBe(false)
    expect(parseWorkspace({ ...emptyWorkspace(), records: [record('2026-03-02', 1), record('2026-03-02', 2)] }).ok).toBe(false)
    expect(parseWorkspace(null).ok).toBe(false)
  })
})

describe('demo data', () => {
  it('is valid, repeatable and respects the loss limit', () => {
    const demo = createDemoWorkspace('2026-06-12')
    expect(demo).toEqual(createDemoWorkspace('2026-06-12'))
    expect(parseWorkspace(demo).ok).toBe(true)
    const { days } = buildLedger(demo)
    expect(days.at(-1)!.date).toBe('2026-06-12')
    expect(days.every((day) => day.loss <= day.targets.maxLoss)).toBe(true)
    expect(days.some((day) => day.loss > 0)).toBe(true)
  })
})

describe('chart scale', () => {
  it('uses round steps that contain every value', () => {
    expect(niceScale(20_000, 44_000).ticks).toEqual([20_000, 30_000, 40_000, 50_000])
    expect(niceScale(0, 14_815).ticks[0]).toBe(0)
    expect(niceScale(-970, 1_575).ticks).toEqual([-1_000, 0, 1_000, 2_000])
    expect(niceScale(100, 100).ticks.length).toBeGreaterThan(1)
    expect(niceScale(0, 0).ticks).toContain(0)
  })
})
