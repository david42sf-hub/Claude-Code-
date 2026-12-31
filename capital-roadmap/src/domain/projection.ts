import { computeMetrics } from './analytics'
import { addDays, daysBetween, endOfYear, startOfYear, weekday } from './dates'
import { nextTradingDay } from './dayPlan'
import type { Ledger, Session } from './ledger'
import { levelForCapital, targetsFor, withdrawalPct } from './levels'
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
  /** Share of each gain actually withdrawn, instead of what each level plans. */
  withdrawnPct?: number | null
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
  const { settings, startBalance, days, scenario = PLAN, pinnedLevel = null, withdrawnPct = null } = input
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
      const withdrawal = result > 0 ? cents((result * (withdrawnPct ?? withdrawalPct(level))) / 100) : 0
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
  minDays = MIN_DAYS_FOR_PACE,
): { scenario: Scenario; withdrawnPct: number | null; days: number } | null {
  const { days } = ledger
  if (days.length < Math.max(1, minDays)) return null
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
    // Without a gain yet, each level's own plan applies.
    withdrawnPct: metrics.grossProfit
      ? clamp((metrics.withdrawals / metrics.grossProfit) * 100, 0, 100)
      : null,
  }
}

/** Below this many recorded days a forecast date can still swing by months. */
export const RELIABLE_PACE_DAYS = 20
/** Shorter histories say little about how often the trader trades. */
const MIN_SPAN_FOR_FREQUENCY = 28

/** Trading days per calendar day: the configured year, or less if results show fewer sessions. */
export function tradingFrequency(ledger: Ledger, today: ISODate): number {
  const planned = clamp(ledger.settings.tradingDaysPerYear / 365, 1 / 365, 1)
  const first = ledger.days[0]
  if (!first) return planned
  const span = daysBetween(first.date, today) + 1
  return span < MIN_SPAN_FOR_FREQUENCY ? planned : Math.min(planned, ledger.days.length / span)
}

/** Calendar date of the nth trading day from now; today counts while it has no result. */
export function dateOfTradingDay(
  nth: number,
  frequency: number,
  today: ISODate,
  todayRecorded: boolean,
  daysPerWeek: number,
): ISODate {
  const date = addDays(today, Math.max(0, Math.ceil(nth / frequency) - (todayRecorded ? 0 : 1)))
  const pastFriday = (weekday(date) + 1) % 7 // Saturday 0, Sunday 1
  return daysPerWeek <= 5 && pastFriday < 2 ? addDays(date, 2 - pastFriday) : date
}

export interface GoalTime {
  date: ISODate
  /** Sessions it takes, counting the next one as the first. */
  tradingDays: number
  /** The same stretch on the calendar, weekends included. */
  calendarDays: number
}

export interface Goal {
  amount: number
  /** If the recorded results continue; null without results, or when they do not get there. */
  atPace: GoalTime | null
  /** If every daily target is met from the current balance. */
  atPlan: GoalTime | null
  /** The one to show: the plan until there are results, then the pace they set. */
  estimate: GoalTime | null
}

export interface GoalForecast {
  /** Recorded days behind the pace; 0 when there are none yet. */
  days: number
  pace: { scenario: Scenario; withdrawnPct: number | null } | null
  /** One entry per milestone not reached yet, the final goal last. */
  goals: Goal[]
}

/** When each pending milestone would be reached if the recorded results simply continued. */
export function forecastGoals(ledger: Ledger, session: Session, today: ISODate): GoalForecast {
  const { settings, balance, peak, days } = ledger
  const pace = paceFromHistory(ledger, 1)
  const base = {
    startBalance: balance,
    peak,
    pinnedLevel: session.isManual ? session.level : null,
    days: 0,
  }
  const recorded = session.day !== null
  const planned = clamp(settings.tradingDaysPerYear / 365, 1 / 365, 1)
  const actual = tradingFrequency(ledger, today)
  const plan = simulate({ ...base, settings })
  const paced =
    pace &&
    simulate({
      ...base,
      settings,
      withdrawnPct: pace.withdrawnPct,
      scenario: pace.scenario,
    })
  // Dates come from the same calendar as the day-by-day list, so both always agree. Only a
  // history with fewer sessions than planned spreads the pace over more days.
  const dates: ISODate[] = []
  const planDate = (nth: number | null | undefined) => {
    if (nth == null) return null
    while (dates.length < nth) {
      const from = dates.length ? addDays(dates.at(-1)!, 1) : recorded ? addDays(today, 1) : today
      dates.push(nextTradingDay(from, settings.tradingDaysPerWeek))
    }
    return dates[nth - 1] ?? today
  }
  const paceDate = (nth: number | null | undefined) =>
    actual >= planned || nth == null
      ? planDate(nth)
      : dateOfTradingDay(nth, actual, today, recorded, settings.tradingDaysPerWeek)
  const time = (date: ISODate | null, tradingDays: number | null | undefined): GoalTime | null =>
    date === null || tradingDays == null
      ? null
      : { date, tradingDays, calendarDays: Math.max(1, daysBetween(planDate(1)!, date) + 1) }
  return {
    days: days.length,
    pace,
    goals: plan.milestones.flatMap(({ amount, day }, index) => {
      if (peak >= amount) return []
      const pacedDay = paced?.milestones[index]!.day
      const atPlan = time(planDate(day), day)
      const atPace = time(paceDate(pacedDay), pacedDay)
      return [{ amount, atPace, atPlan, estimate: pace ? atPace : atPlan }]
    }),
  }
}
