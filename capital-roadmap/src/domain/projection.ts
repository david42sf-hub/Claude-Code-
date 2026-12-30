import { computeMetrics } from './analytics'
import { daysBetween, endOfYear, startOfYear } from './dates'
import type { Ledger } from './ledger'
import { levelForCapital, targetsFor } from './levels'
import { cents, clamp } from './money'
import type { ISODate, LevelConfig, Settings } from './types'

/** Assumed quality of execution. The plan itself is 100% winning days at full target. */
export interface Scenario {
  /** 0–100: share of days that end in profit. */
  winRate: number
  /** Average winning day, as % of the daily gross target. */
  winPct: number
  /** Average non-winning day, as % of the maximum daily loss. */
  lossPct: number
}

export const PLAN: Scenario = { winRate: 100, winPct: 100, lossPct: 0 }

export interface SimulationInput {
  settings: Settings
  startBalance: number
  /** Highest balance already reached, so a level held in a drawdown is respected. */
  peak?: number
  pinnedLevel?: LevelConfig | null
  days: number
  scenario?: Scenario
}

export interface SimulationPoint {
  day: number
  balance: number
  withdrawals: number
  /** Accumulated P&L before withdrawals, net of losing days. */
  profit: number
  levelId: number
}

export interface Simulation {
  points: SimulationPoint[]
  final: SimulationPoint
  /** Balance + accumulated withdrawals at the end. */
  wealth: number
  milestones: { amount: number; day: number | null }[]
  winningDays: number
  losingDays: number
  /** Day the balance ran out, if it did. */
  depletedOn: number | null
}

/** How far past the horizon milestones are searched. */
export const MILESTONE_SEARCH_DAYS = 2_500

export function simulate(input: SimulationInput): Simulation {
  const { settings, startBalance, days, scenario = PLAN, pinnedLevel = null } = input
  const goals = [...settings.levels.map((level) => level.threshold), settings.finalGoal]
  const milestones = goals.map((amount) => ({
    amount,
    day: startBalance >= amount ? 0 : (null as number | null),
  }))

  let balance = cents(startBalance)
  let peak = Math.max(balance, input.peak ?? balance)
  let withdrawals = 0
  let profit = 0
  let winningDays = 0
  let losingDays = 0
  let depletedOn: number | null = null
  const levelNow = () => pinnedLevel ?? levelForCapital(settings.levels, peak)
  const points: SimulationPoint[] = [
    { day: 0, balance, withdrawals, profit, levelId: levelNow().id },
  ]

  const winShare = clamp(scenario.winRate, 0, 100) / 100
  // Rounded to nearest, so even a short horizon carries its fair share of winning days.
  const winsBy = (day: number) => Math.floor(day * winShare + 0.5 + 1e-9)
  const horizon = Math.max(days, MILESTONE_SEARCH_DAYS)
  for (let day = 1; day <= horizon; day++) {
    if (day > days && milestones.every((item) => item.day !== null)) break
    const level = levelNow()
    if (depletedOn === null) {
      const targets = targetsFor(level, settings)
      // Losing days are spread evenly, so the same inputs always give the same path.
      const wins = winsBy(day) > winsBy(day - 1)
      const result = wins
        ? cents((targets.grossProfit * scenario.winPct) / 100)
        : -Math.min(balance, cents((targets.maxLoss * scenario.lossPct) / 100))
      const withdrawal = result > 0 ? cents((result * settings.withdrawalPct) / 100) : 0
      balance = cents(balance + result - withdrawal)
      profit = cents(profit + result)
      withdrawals = cents(withdrawals + withdrawal)
      peak = Math.max(peak, balance)
      if (day <= days) {
        if (wins) winningDays++
        else losingDays++
      }
      for (const item of milestones) if (item.day === null && balance >= item.amount) item.day = day
      if (balance <= 0) depletedOn = day
    }
    if (day <= days) points.push({ day, balance, withdrawals, profit, levelId: level.id })
    else if (depletedOn !== null) break
  }

  const final = points.at(-1)!
  return {
    points,
    final,
    wealth: cents(final.balance + final.withdrawals),
    milestones,
    winningDays,
    losingDays,
    depletedOn: depletedOn !== null && depletedOn <= days ? depletedOn : null,
  }
}

/** Trading days left this year, prorated from the configured annual total. */
export function tradingDaysLeft(settings: Settings, today: ISODate, todayRecorded: boolean): number {
  const end = endOfYear(today)
  const yearLength = daysBetween(startOfYear(today), end) + 1
  const calendarDays = daysBetween(today, end) + (todayRecorded ? 0 : 1)
  return Math.round((settings.tradingDaysPerYear * calendarDays) / yearLength)
}

export const MIN_DAYS_FOR_PACE = 5

/** Turns recorded results into scenario assumptions; null until there is enough history. */
export function paceFromHistory(
  ledger: Ledger,
): { scenario: Scenario; withdrawalPct: number; days: number } | null {
  const { days, settings } = ledger
  if (days.length < MIN_DAYS_FOR_PACE) return null
  const metrics = computeMetrics(days)
  const average = (values: number[]) =>
    values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0
  const wins = days.filter((day) => day.grossPnl > 0)
  const others = days.filter((day) => day.grossPnl <= 0)
  const share = (value: number, whole: number) => (whole > 0 ? (value / whole) * 100 : 0)
  return {
    days: days.length,
    scenario: {
      winRate: metrics.winRate,
      winPct: average(wins.map((day) => share(day.grossPnl, day.targets.grossProfit))),
      lossPct: average(others.map((day) => share(day.loss, day.targets.maxLoss))),
    },
    withdrawalPct: metrics.grossProfit
      ? clamp((metrics.withdrawals / metrics.grossProfit) * 100, 0, 100)
      : settings.withdrawalPct,
  }
}
