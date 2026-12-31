import { COMPOUND_2027, compoundDays, compoundPlan, type CompoundRow } from './compound'
import { daysBetween } from './dates'
import { originalPlan, type PlanDay } from './dayPlan'
import { capitalProgress, currentSession, type Ledger } from './ledger'
import { cents } from './money'
import { forecastGoals } from './projection'
import type { ISODate } from './types'

/** When the plan or the compound gets to an amount. */
export type Arrival =
  /** It opens with that much. */
  | { kind: 'start' }
  /** `days` are trading days, counting its own first day as 1. */
  | { kind: 'day'; date: ISODate; days: number }
  | { kind: 'never' }

/** The same for the recorded results. */
export type ResultArrival =
  | { kind: 'none' }
  | { kind: 'start' }
  | { kind: 'reached'; date: ISODate }
  /** If the results so far continue. */
  | { kind: 'estimate'; date: ISODate }
  | { kind: 'never' }

export interface LevelComparison {
  name: string
  amount: number
  plan: Arrival
  compound: Arrival
  results: ResultArrival
  /** Calendar days the compound arrives before the plan; negative if later, null if not comparable. */
  compoundLead: number | null
}

export interface PathPoint {
  date: ISODate
  plan: number | null
  compound: number | null
  results: number | null
  /** Taken out of each path so far. */
  planOut: number | null
  compoundOut: number | null
}

export interface PathEnd {
  balance: number
  takenOut: number
}

export interface Comparison {
  plan: PlanDay[]
  compound: CompoundRow[]
  /** First day and opening balance of the plan. */
  planFrom: { date: ISODate; balance: number }
  levels: LevelComparison[]
  points: PathPoint[]
  /** Both paths on the last trading day of 2027. */
  end: { date: ISODate; plan: PathEnd | null; compound: PathEnd }
  /** The last balance of the account beside the plan that day; null without results. */
  latest: { date: ISODate; balance: number; plan: number } | null
}

export const arrivalDate = (arrival: Arrival | ResultArrival): ISODate | null =>
  'date' in arrival ? arrival.date : null

/**
 * The account's plan since its first day and the compound table, both to the end of 2027 and
 * with every target met, beside what the account has really done.
 */
export function comparePaths(ledger: Ledger, today: ISODate): Comparison {
  const { settings, days } = ledger
  const plan = originalPlan(ledger, today, COMPOUND_2027.endDate)
  const compound = compoundDays(compoundPlan(settings.compound))
  const opening = plan[0]!.opening
  const forecast = new Map(
    forecastGoals(ledger, currentSession(ledger, today), today).goals.map((goal) => [goal.amount, goal.atPace]),
  )

  const levels = capitalProgress(ledger).milestones.map(({ amount, level, reached, reachedOn }): LevelComparison => {
    const planned = plan.findIndex((item) => item.closing! >= amount)
    const row = compound.find((item) => item.balance >= amount)
    const mine: Arrival =
      amount <= opening
        ? { kind: 'start' }
        : planned >= 0
          ? { kind: 'day', date: plan[planned]!.date, days: planned + 1 }
          : { kind: 'never' }
    const theirs: Arrival =
      amount <= settings.compound.startBalance
        ? { kind: 'start' }
        : row
          ? { kind: 'day', date: row.date, days: row.day }
          : { kind: 'never' }
    const estimate = forecast.get(amount)
    const results: ResultArrival = !days.length
      ? { kind: 'none' }
      : reached
        ? reachedOn
          ? { kind: 'reached', date: reachedOn }
          : { kind: 'start' }
        : estimate
          ? { kind: 'estimate', date: estimate.date }
          : { kind: 'never' }
    const [from, to] = [arrivalDate(theirs), arrivalDate(mine)]
    return {
      name: level ? `Level ${level.id}` : 'Goal',
      amount,
      plan: mine,
      compound: theirs,
      results,
      compoundLead: from && to ? daysBetween(from, to) : null,
    }
  })

  const points = new Map<ISODate, PathPoint>()
  const put = (date: ISODate, values: Partial<PathPoint>) => {
    const empty = { date, plan: null, compound: null, results: null, planOut: null, compoundOut: null }
    points.set(date, { ...(points.get(date) ?? empty), ...values })
  }
  let planOut = 0
  for (const { date, closing, targets } of plan) {
    planOut = cents(planOut + targets.withdrawal)
    put(date, { plan: closing, planOut })
  }
  let compoundOut = 0
  for (const { date, balance, cashOut } of compound) {
    compoundOut = cents(compoundOut + cashOut)
    put(date, { compound: balance, compoundOut })
  }
  if (days.length) for (const { date, balance } of ledger.timeline) put(date, { results: balance })

  const sorted = [...points.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
  const last = compound.at(-1)!
  const planEnd = sorted.findLast((point) => point.plan !== null && point.date <= last.date)
  const result = sorted.findLast((point) => point.results !== null)
  const planThen = result && sorted.findLast((point) => point.plan !== null && point.date <= result.date)
  return {
    plan,
    compound,
    planFrom: { date: plan[0]!.date, balance: opening },
    levels,
    points: sorted,
    end: {
      date: last.date,
      plan: planEnd ? { balance: planEnd.plan!, takenOut: planEnd.planOut! } : null,
      compound: { balance: last.balance, takenOut: compoundOut },
    },
    latest: result
      ? { date: result.date, balance: result.results!, plan: planThen?.plan ?? opening }
      : null,
  }
}

/** The same points with the plan and the compound ending on the day each one gets to `top`. */
export function pointsUpTo({ points }: Comparison, top: number): PathPoint[] {
  const ends = (key: 'plan' | 'compound') => points.find((point) => (point[key] ?? 0) >= top)?.date ?? '9999'
  const [planEnd, compoundEnd] = [ends('plan'), ends('compound')]
  return points
    .map((point) => ({
      ...point,
      plan: point.date <= planEnd ? point.plan : null,
      compound: point.date <= compoundEnd ? point.compound : null,
    }))
    .filter((point) => point.plan !== null || point.compound !== null || point.results !== null)
}
