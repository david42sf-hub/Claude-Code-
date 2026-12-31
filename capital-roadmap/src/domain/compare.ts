import { COMPOUND_2027, compoundDays, compoundPlan, type CompoundRow } from './compound'
import { daysBetween } from './dates'
import { planByDay, type PlanDay } from './dayPlan'
import { capitalProgress, type Ledger } from './ledger'
import type { ISODate } from './types'

/** When one path gets to an amount. */
export type Arrival =
  /** It already opened with that much. */
  | { kind: 'start' }
  | { kind: 'reached'; date: ISODate }
  /** `days` are trading days, counting the next session as the first. */
  | { kind: 'ahead'; date: ISODate; days: number }
  | { kind: 'never' }

export interface LevelComparison {
  name: string
  amount: number
  plan: Arrival
  compound: Arrival
  /** Calendar days the compound arrives before the plan; negative if later, null if not comparable. */
  compoundLead: number | null
}

export interface Comparison {
  plan: PlanDay[]
  compound: CompoundRow[]
  levels: LevelComparison[]
}

export const arrivalDate = (arrival: Arrival): ISODate | null => ('date' in arrival ? arrival.date : null)

/** The account's plan, if every target is met, beside the compound table, both to the end of 2027. */
export function comparePaths(ledger: Ledger, today: ISODate): Comparison {
  const { settings } = ledger
  const plan = planByDay(ledger, today, COMPOUND_2027.endDate)
  const compound = compoundDays(compoundPlan(settings.compound))
  const session = plan.find((item) => item.isAhead)?.date ?? today
  const ahead = (dates: ISODate[], date: ISODate): Arrival =>
    date < session
      ? { kind: 'reached', date }
      : { kind: 'ahead', date, days: dates.filter((item) => item >= session && item <= date).length }
  const planDates = plan.filter((item) => item.isAhead).map((item) => item.date)
  const compoundDates = compound.map((row) => row.date)

  const levels = capitalProgress(ledger).milestones.map(({ amount, level, reached, reachedOn }): LevelComparison => {
    const planDay = plan.find((item) => item.isAhead && item.closing! >= amount)
    const row = compound.find((item) => item.balance >= amount)
    const mine: Arrival = reached
      ? reachedOn
        ? { kind: 'reached', date: reachedOn }
        : { kind: 'start' }
      : planDay
        ? ahead(planDates, planDay.date)
        : { kind: 'never' }
    const theirs: Arrival =
      amount <= settings.compound.startBalance
        ? { kind: 'start' }
        : row
          ? ahead(compoundDates, row.date)
          : { kind: 'never' }
    const [from, to] = [arrivalDate(theirs), arrivalDate(mine)]
    return {
      name: level ? `Level ${level.id}` : 'Goal',
      amount,
      plan: mine,
      compound: theirs,
      compoundLead: from && to ? daysBetween(from, to) : null,
    }
  })
  return { plan, compound, levels }
}

export interface PathPoint {
  date: ISODate
  plan: number | null
  compound: number | null
}

/** Both balances day by day. With `top`, each path stops on the day it gets there. */
export function pathPoints({ plan, compound }: Comparison, top = Infinity): PathPoint[] {
  const until = (points: [ISODate, number][]) => {
    const last = points.findIndex(([, balance]) => balance >= top)
    return new Map(last < 0 ? points : points.slice(0, last + 1))
  }
  const mine = until(plan.flatMap((item) => (item.closing === null ? [] : [[item.date, item.closing]])))
  const theirs = until(compound.map((row) => [row.date, row.balance]))
  return [...new Set([...mine.keys(), ...theirs.keys()])].sort().map((date) => ({
    date,
    plan: mine.get(date) ?? null,
    compound: theirs.get(date) ?? null,
  }))
}
