import {
  addDays,
  endOfMonth,
  endOfWeek,
  monthName,
  shortDate,
  startOfMonth,
  startOfWeek,
} from './dates'
import { levelAfter, stateAt, type Ledger, type LedgerDay } from './ledger'
import { targetsFor } from './levels'
import { cents, percentOf, sum } from './money'
import type { DayTargets, ISODate, LevelConfig } from './types'

export type PeriodKind = 'week' | 'month'

export interface TargetSlice {
  level: LevelConfig
  recorded: number
  /** Planned trading days without a result, valued at the level left in force. */
  open: number
  perDay: DayTargets
}

export interface Period {
  kind: PeriodKind
  start: ISODate
  end: ISODate
  label: string
  days: LedgerDay[]
  plannedDays: number
  slices: TargetSlice[]
  targets: DayTargets
  /** Target of the recorded days only: a fair yardstick mid-period. */
  targetToDate: number
  pnl: number
  losses: number
  withdrawals: number
  reinvestment: number
  achievedPct: number
  pacePct: number
  opening: number
  closing: number
  netGrowth: number
  adjustments: number
}

const bounds = {
  week: { start: startOfWeek, end: endOfWeek },
  month: { start: startOfMonth, end: endOfMonth },
}

export function buildPeriod(ledger: Ledger, kind: PeriodKind, date: ISODate): Period {
  const start = bounds[kind].start(date)
  const end = bounds[kind].end(date)
  const { settings } = ledger
  const days = ledger.days.filter((day) => day.date >= start && day.date <= end)
  const configured = kind === 'week' ? settings.tradingDaysPerWeek : settings.tradingDaysPerMonth
  const plannedDays = Math.max(configured, days.length)

  // Each recorded day keeps its own level; later levels never rewrite earlier days.
  const slices = new Map<number, TargetSlice>()
  const add = (level: LevelConfig, key: 'recorded' | 'open', count: number) => {
    if (count === 0) return
    const slice = slices.get(level.id) ?? {
      level,
      recorded: 0,
      open: 0,
      perDay: targetsFor(level, settings),
    }
    slice[key] += count
    slices.set(level.id, slice)
  }
  for (const day of days) add(day.level, 'recorded', 1)
  add(levelAfter(ledger, end), 'open', plannedDays - days.length)
  const parts = [...slices.values()].sort((a, b) => a.level.id - b.level.id)
  const total = (pick: (targets: DayTargets) => number) =>
    sum(parts.map((part) => pick(part.perDay) * (part.recorded + part.open)))

  const targets: DayTargets = {
    grossProfit: total((t) => t.grossProfit),
    withdrawal: total((t) => t.withdrawal),
    reinvestment: total((t) => t.reinvestment),
    maxLoss: total((t) => t.maxLoss),
  }
  const targetToDate = sum(days.map((day) => day.targets.grossProfit))
  const pnl = sum(days.map((day) => day.grossPnl))
  const withdrawals = sum(days.map((day) => day.withdrawal))
  const opening = stateAt(ledger, start, { before: true }).balance
  const closing = stateAt(ledger, end).balance
  const netGrowth = cents(pnl - withdrawals)

  return {
    kind,
    start,
    end,
    label: kind === 'month' ? monthName(start) : `${shortDate(start)} – ${shortDate(end)}`,
    days,
    plannedDays,
    slices: parts,
    targets,
    targetToDate,
    pnl,
    losses: sum(days.map((day) => day.loss)),
    withdrawals,
    reinvestment: sum(days.map((day) => day.reinvestment)),
    achievedPct: percentOf(pnl, targets.grossProfit),
    pacePct: percentOf(pnl, targetToDate),
    opening,
    closing,
    netGrowth,
    adjustments: cents(closing - opening - netGrowth),
  }
}

/** Every period with results, plus the current one, oldest first. */
export function listPeriods(ledger: Ledger, kind: PeriodKind, today: ISODate): Period[] {
  const starts = new Set(ledger.days.map((day) => bounds[kind].start(day.date)))
  starts.add(bounds[kind].start(today))
  return [...starts].sort().map((start) => buildPeriod(ledger, kind, start))
}

/** Opening point plus one point per recorded day. */
export function periodBalanceSeries(period: Period): { date: ISODate; balance: number }[] {
  if (period.days.length === 0) return []
  return [
    { date: addDays(period.days[0]!.date, -1), balance: period.days[0]!.opening },
    ...period.days.map((day) => ({ date: day.date, balance: day.closing })),
  ]
}
