import { addDays, endOfMonth, startOfMonth, startOfWeek, startOfYear } from './dates'
import type { Ledger, LedgerDay } from './ledger'
import { cents, percentOf, sum } from './money'
import type { ISODate } from './types'

export type RangePreset = 'all' | '7d' | '30d' | 'month' | 'prev-month' | 'year' | 'custom'

export interface DateRange {
  from: ISODate
  to: ISODate
}

export function presetRange(preset: Exclude<RangePreset, 'custom'>, today: ISODate): DateRange {
  switch (preset) {
    case 'all':
      return { from: '0001-01-01', to: '9999-12-31' }
    case '7d':
      return { from: addDays(today, -6), to: today }
    case '30d':
      return { from: addDays(today, -29), to: today }
    case 'month':
      return { from: startOfMonth(today), to: today }
    case 'prev-month': {
      const lastDay = addDays(startOfMonth(today), -1)
      return { from: startOfMonth(lastDay), to: endOfMonth(lastDay) }
    }
    case 'year':
      return { from: startOfYear(today), to: today }
  }
}

export function daysInRange(ledger: Ledger, range: DateRange): LedgerDay[] {
  return ledger.days.filter((day) => day.date >= range.from && day.date <= range.to)
}

export interface Metrics {
  days: number
  netProfit: number
  /** Winning days only. */
  grossProfit: number
  /** Losing days only, as a positive magnitude. */
  grossLoss: number
  withdrawals: number
  reinvestment: number
  netGrowth: number
  winningDays: number
  losingDays: number
  flatDays: number
  winRate: number
  /** Net result per recorded day. */
  averageDay: number
  averageWin: number
  averageLoss: number
  /** null while there are no losing days: the ratio is undefined. */
  profitFactor: number | null
  maxDrawdown: number
  maxDrawdownPct: number
}

export function computeMetrics(days: readonly LedgerDay[]): Metrics {
  const wins = days.filter((day) => day.grossPnl > 0)
  const losses = days.filter((day) => day.grossPnl < 0)
  const grossProfit = sum(wins.map((day) => day.grossPnl))
  const grossLoss = sum(losses.map((day) => day.loss))
  const netProfit = cents(grossProfit - grossLoss)
  const withdrawals = sum(days.map((day) => day.withdrawal))
  return {
    days: days.length,
    netProfit,
    grossProfit,
    grossLoss,
    withdrawals,
    reinvestment: sum(days.map((day) => day.reinvestment)),
    netGrowth: cents(netProfit - withdrawals),
    winningDays: wins.length,
    losingDays: losses.length,
    flatDays: days.length - wins.length - losses.length,
    winRate: percentOf(wins.length, days.length),
    averageDay: days.length ? cents(netProfit / days.length) : 0,
    averageWin: wins.length ? cents(grossProfit / wins.length) : 0,
    averageLoss: losses.length ? cents(grossLoss / losses.length) : 0,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    ...drawdown(days),
  }
}

/**
 * Largest fall of trading equity from a previous high. Equity is the opening
 * capital plus accumulated P&L, so withdrawals and deposits don't distort it.
 */
export function drawdown(days: readonly LedgerDay[]): {
  maxDrawdown: number
  maxDrawdownPct: number
} {
  let equity = days[0]?.opening ?? 0
  let peak = equity
  let maxDrawdown = 0
  let maxDrawdownPct = 0
  for (const day of days) {
    equity = cents(equity + day.grossPnl)
    peak = Math.max(peak, equity)
    maxDrawdown = Math.max(maxDrawdown, cents(peak - equity))
    maxDrawdownPct = Math.max(maxDrawdownPct, percentOf(peak - equity, peak))
  }
  return { maxDrawdown, maxDrawdownPct }
}

/** Net P&L per calendar week or month, using only the days given. */
export function groupPnl(
  days: readonly LedgerDay[],
  kind: 'week' | 'month',
): { start: ISODate; opening: number; pnl: number; target: number }[] {
  const groups = new Map<ISODate, LedgerDay[]>()
  for (const day of days) {
    const start = kind === 'week' ? startOfWeek(day.date) : startOfMonth(day.date)
    groups.set(start, [...(groups.get(start) ?? []), day])
  }
  return [...groups].map(([start, group]) => ({
    start,
    opening: group[0]!.opening,
    pnl: sum(group.map((day) => day.grossPnl)),
    target: sum(group.map((day) => day.targets.grossProfit)),
  }))
}
