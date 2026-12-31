import { COMPOUND_2027, compoundDays, compoundPlan } from './compound'
import { addDays, endOfMonth, weekday } from './dates'
import { levelForSession, stateAt, type Ledger, type LedgerDay } from './ledger'
import { levelForCapital, overrideOn, targetsFor } from './levels'
import { cents } from './money'
import type { DayTargets, ISODate, LevelConfig, Settings } from './types'

const HOLIDAYS = new Set(COMPOUND_2027.holidays.map((holiday) => holiday.date))

/** Weeks fill up from Monday: 5 days a week is Monday to Friday. */
export function isTradingDay(date: ISODate, daysPerWeek: number): boolean {
  const closed = HOLIDAYS.has(date) || /-(01-01|12-25)$/.test(date)
  return !closed && (weekday(date) + 6) % 7 < daysPerWeek
}

export function nextTradingDay(from: ISODate, daysPerWeek: number): ISODate {
  let date = from
  while (!isTradingDay(date, daysPerWeek)) date = addDays(date, 1)
  return date
}

/** The day the plan is on: today, or its first trading day while that is still ahead. */
export function planToday(settings: Settings, calendarDay: ISODate): ISODate {
  if (!settings.startDate) return calendarDay
  const first = nextTradingDay(settings.startDate, settings.tradingDaysPerWeek)
  return first > calendarDay ? first : calendarDay
}

export const compoundTargets = (settings: Settings): Map<ISODate, number> =>
  new Map(compoundDays(compoundPlan(settings.compound)).map((row) => [row.date, cents(row.earnings)]))

export interface PlanDay {
  date: ISODate
  level: LevelConfig
  /** First listed day at a level different from the day before. */
  isNewLevel: boolean
  targets: DayTargets
  opening: number
  /** Actual close of a recorded day; otherwise the close if the target is met. */
  closing: number | null
  /** The recorded result, when there is one. */
  day: LedgerDay | null
  isAhead: boolean
  /** What the compound table earns that day; null on days it does not cover. A reference only. */
  compound: number | null
}

/** About a year, for plans that never reach the goal. */
const MAX_DAYS_AHEAD = 260

/**
 * Target and loss limit of every trading day since the first record. Days ahead assume each
 * target is met, so their level follows that path; the list ends with the month that reaches
 * the final goal, and always covers the next month. `until` makes it go on at least to that day.
 */
export function planByDay(ledger: Ledger, today: ISODate, until?: ISODate): PlanDay[] {
  const { settings, overrides, days } = ledger
  const { tradingDaysPerWeek } = settings
  const compound = compoundTargets(settings)
  const plan: PlanDay[] = []
  const add = (entry: Omit<PlanDay, 'isNewLevel' | 'targets' | 'compound'>) => {
    const previous = plan.at(-1)
    plan.push({
      ...entry,
      isNewLevel: !!previous && previous.level.id !== entry.level.id,
      targets: targetsFor(entry.level, settings),
      compound: compound.get(entry.date) ?? null,
    })
  }

  const from = days[0]?.date ?? today
  const last = days.at(-1)?.date
  const ahead = last && last >= today ? addDays(last, 1) : today
  let carried = ledger.startingBalance
  for (let date = from; date < ahead; date = addDays(date, 1)) {
    const day = ledger.byDate.get(date) ?? null
    if (day) carried = day.closing
    else if (!isTradingDay(date, tradingDaysPerWeek)) continue
    add({
      date,
      level: day?.level ?? levelForSession(ledger, date),
      opening: day?.opening ?? carried,
      closing: day?.closing ?? null,
      day,
      isAhead: false,
    })
  }

  let { balance, peak } = ledger
  let end = endOfMonth(addDays(endOfMonth(ahead), 1))
  let reached = peak >= settings.finalGoal
  let count = 0
  const goesOn = (date: ISODate) =>
    (until !== undefined && date <= until) || (count < MAX_DAYS_AHEAD && (!reached || date <= end))
  for (let date = ahead; goesOn(date); date = addDays(date, 1)) {
    if (!isTradingDay(date, tradingDaysPerWeek)) continue
    count++
    const level = overrideOn(settings, overrides, date) ?? levelForCapital(settings.levels, peak)
    const opening = balance
    balance = cents(balance + targetsFor(level, settings).reinvestment)
    peak = Math.max(peak, balance)
    add({ date, level, opening, closing: balance, day: null, isAhead: true })
    if (!reached && peak >= settings.finalGoal) {
      reached = true
      if (endOfMonth(date) > end) end = endOfMonth(date)
    }
  }
  return plan
}

/**
 * The plan as it was on its first day: every target met since the starting balance, whatever the
 * results have been. It stays put, so results can be measured against it, until the trader
 * restarts it from a later day and balance.
 */
export function originalPlan(ledger: Ledger, today: ISODate, until: ISODate): PlanDay[] {
  const { settings, startingBalance } = ledger
  const { startDate, planStart, tradingDaysPerWeek } = settings
  const planned = startDate && nextTradingDay(startDate, tradingDaysPerWeek)
  const first = [planned, ledger.days[0]?.date].filter((date) => !!date).sort()[0] ?? today
  const restarted = planStart && planStart.date > first ? planStart : null
  const balance = restarted?.balance ?? startingBalance
  // Levels never step down, so a restarted plan keeps the level its account had earned.
  const peak = restarted ? Math.max(balance, stateAt(ledger, restarted.date, { before: true }).peak) : balance
  const untouched = { ...ledger, days: [], byDate: new Map(), timeline: [], balance, peak }
  return planByDay(untouched, restarted?.date ?? first, until)
}
