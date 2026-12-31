import { addDays } from './dates'
import { levelForCapital, overrideOn, targetsFor } from './levels'
import { cents, sum } from './money'
import type {
  DailyRecord,
  DayTargets,
  ISODate,
  LevelConfig,
  LevelOverride,
  Settings,
  Workspace,
} from './types'

export interface LedgerDay {
  record: DailyRecord
  date: ISODate
  level: LevelConfig
  targets: DayTargets
  opening: number
  grossPnl: number
  withdrawal: number
  /** Profit kept in the account. Already inside `closing`: never add it again. */
  reinvestment: number
  /** Positive magnitude of a losing day, otherwise 0. */
  loss: number
  /** opening + grossPnl − withdrawal */
  closing: number
  cumulativePnl: number
  cumulativeWithdrawals: number
  cumulativeReinvestment: number
}

/** End-of-day state on every date where the balance changed. */
export interface TimelinePoint {
  date: ISODate
  balance: number
  /** Highest balance so far. Drives the automatic level, which never steps down. */
  peak: number
}

export interface Ledger {
  settings: Settings
  overrides: LevelOverride[]
  days: LedgerDay[]
  byDate: Map<ISODate, LedgerDay>
  timeline: TimelinePoint[]
  startingBalance: number
  balance: number
  peak: number
  /** Net of losing days, before withdrawals. */
  netProfit: number
  totalWithdrawals: number
  totalReinvestment: number
  totalAdjustments: number
  /** netProfit − totalWithdrawals: capital growth produced by trading. */
  netGrowth: number
  /** Current balance + cumulative withdrawals. */
  totalWealth: number
}

/** Retained part of a profitable day. A loss is never negative reinvestment. */
export function retainedProfit(grossPnl: number, withdrawal: number): number {
  return cents(Math.max(0, Math.max(0, grossPnl) - withdrawal))
}

/** Replays the account from its starting balance. Everything shown as "actual" comes from here. */
export function buildLedger(workspace: Workspace): Ledger {
  const { settings, levelOverrides } = workspace
  const counts = ({ date }: { date: ISODate }) => !settings.startDate || date >= settings.startDate
  const records = workspace.records.filter(counts)
  const adjustments = workspace.adjustments.filter(counts)
  const recordByDate = new Map(records.map((record) => [record.date, record]))
  const adjustmentByDate = new Map<ISODate, number>()
  for (const { date, amount } of adjustments) {
    adjustmentByDate.set(date, cents((adjustmentByDate.get(date) ?? 0) + amount))
  }
  const dates = [...new Set([...recordByDate.keys(), ...adjustmentByDate.keys()])].sort()

  let balance = cents(settings.startingBalance)
  let peak = balance
  let cumulativePnl = 0
  let cumulativeWithdrawals = 0
  let cumulativeReinvestment = 0
  const days: LedgerDay[] = []
  const timeline: TimelinePoint[] = []

  for (const date of dates) {
    const record = recordByDate.get(date)
    if (record) {
      // The level is fixed by the capital held before the session, so a threshold
      // crossed today only takes effect on the next trading day.
      const level =
        overrideOn(settings, levelOverrides, date) ?? levelForCapital(settings.levels, peak)
      const opening = balance
      const reinvestment = retainedProfit(record.grossPnl, record.withdrawal)
      balance = cents(opening + record.grossPnl - record.withdrawal)
      cumulativePnl = cents(cumulativePnl + record.grossPnl)
      cumulativeWithdrawals = cents(cumulativeWithdrawals + record.withdrawal)
      cumulativeReinvestment = cents(cumulativeReinvestment + reinvestment)
      days.push({
        record,
        date,
        level,
        targets: targetsFor(level, settings),
        opening,
        grossPnl: record.grossPnl,
        withdrawal: record.withdrawal,
        reinvestment,
        loss: Math.max(0, -record.grossPnl),
        closing: balance,
        cumulativePnl,
        cumulativeWithdrawals,
        cumulativeReinvestment,
      })
    }
    // Adjustments apply after that day's close.
    const adjustment = adjustmentByDate.get(date)
    if (adjustment !== undefined) balance = cents(balance + adjustment)
    // Before any trading, an adjustment redefines the starting capital instead of a peak.
    peak = days.length === 0 ? balance : Math.max(peak, balance)
    timeline.push({ date, balance, peak })
  }

  return {
    settings,
    overrides: levelOverrides,
    days,
    byDate: new Map(days.map((day) => [day.date, day])),
    timeline,
    startingBalance: cents(settings.startingBalance),
    balance,
    peak,
    netProfit: cumulativePnl,
    totalWithdrawals: cumulativeWithdrawals,
    totalReinvestment: cumulativeReinvestment,
    totalAdjustments: sum(adjustments.map((item) => item.amount)),
    netGrowth: cents(cumulativePnl - cumulativeWithdrawals),
    totalWealth: cents(balance + cumulativeWithdrawals),
  }
}

/** Last state on or before a date (or strictly before it). */
export function stateAt(
  ledger: Ledger,
  date: ISODate,
  { before = false } = {},
): { balance: number; peak: number } {
  let found: { balance: number; peak: number } = {
    balance: ledger.startingBalance,
    peak: ledger.startingBalance,
  }
  for (const point of ledger.timeline) {
    if (before ? point.date >= date : point.date > date) break
    found = point
  }
  return found
}

/** Level a new session on `date` would trade, given everything recorded before it. */
export function levelForSession(ledger: Ledger, date: ISODate): LevelConfig {
  return (
    overrideOn(ledger.settings, ledger.overrides, date) ??
    levelForCapital(ledger.settings.levels, stateAt(ledger, date, { before: true }).peak)
  )
}

/** Level left in force once everything up to and including `date` is accounted for. */
export function levelAfter(ledger: Ledger, date: ISODate): LevelConfig {
  return (
    overrideOn(ledger.settings, ledger.overrides, date) ??
    levelForCapital(ledger.settings.levels, stateAt(ledger, date).peak)
  )
}

export interface Session {
  date: ISODate
  /** Present once today's result is recorded. */
  day: LedgerDay | null
  level: LevelConfig
  targets: DayTargets
  /** Set when the next session will trade a different level. */
  nextLevel: LevelConfig | null
  isManual: boolean
}

export function currentSession(ledger: Ledger, date: ISODate): Session {
  const day = ledger.byDate.get(date) ?? null
  const level = day?.level ?? levelForSession(ledger, date)
  const next = levelForSession(ledger, addDays(date, 1))
  return {
    date,
    day,
    level,
    targets: targetsFor(level, ledger.settings),
    nextLevel: next.id === level.id ? null : next,
    isManual: overrideOn(ledger.settings, ledger.overrides, date) !== null,
  }
}

export interface Milestone {
  amount: number
  /** The level this milestone unlocks; null for the final goal. */
  level: LevelConfig | null
  reached: boolean
  reachedOn: ISODate | null
}

export interface Progress {
  milestones: Milestone[]
  current: Milestone | null
  next: Milestone | null
  /** Dollars from today's balance to the next milestone. */
  toNext: number
  /** 0–100 between the current and next milestone. */
  segmentPct: number
  /** 0–100 of the distance from the starting capital to the final goal. */
  overallPct: number
  /** Dollars the balance sits below the highest milestone it reached. */
  belowCurrent: number
}

export function capitalProgress(ledger: Ledger): Progress {
  const { settings, balance, peak, startingBalance } = ledger
  const steps = [
    ...settings.levels.map((level) => ({ amount: level.threshold, level })),
    { amount: settings.finalGoal, level: null },
  ]
  const milestones = steps.map(({ amount, level }): Milestone => {
    const reached = peak >= amount
    const crossing = ledger.timeline.find((point) => point.balance >= amount)
    return {
      amount,
      level,
      reached,
      reachedOn: reached && startingBalance < amount ? (crossing?.date ?? null) : null,
    }
  })
  const next = milestones.find((item) => !item.reached) ?? null
  const current = milestones.findLast((item) => item.reached) ?? null
  const floor = current?.amount ?? Math.min(startingBalance, balance)
  const toNext = next ? cents(next.amount - balance) : 0
  const span = settings.finalGoal - startingBalance
  const pct = (value: number) => Math.min(100, Math.max(0, value * 100))
  return {
    milestones,
    current,
    next,
    toNext,
    segmentPct: next ? pct((balance - floor) / (next.amount - floor)) : 100,
    overallPct: span > 0 ? pct((balance - startingBalance) / span) : 100,
    belowCurrent: current ? Math.max(0, cents(current.amount - balance)) : 0,
  }
}
