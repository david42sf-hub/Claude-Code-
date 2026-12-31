import { addDays, endOfWeek, startOfMonth, weekday } from './dates'
import { cents, sum } from './money'
import type { CompoundSettings, ISODate } from './types'

export interface CompoundPlan extends CompoundSettings {
  /** Last calendar day covered. */
  endDate: ISODate
  /** Weekdays without trading. */
  holidays: { date: ISODate; name: string }[]
}

/** The trader's own table: $20,000 at 2% a day, 95% reinvested, all through 2027. */
export const COMPOUND_2027: CompoundPlan = {
  startBalance: 20_000,
  startDate: '2027-01-01',
  endDate: '2027-12-31',
  dailyPct: 2,
  reinvestPct: 95,
  holidays: [
    { date: '2027-01-01', name: "New Year's Day" },
    { date: '2027-01-18', name: 'Martin Luther King Jr. Day' },
    { date: '2027-02-15', name: 'Presidents Day' },
    { date: '2027-05-31', name: 'Memorial Day' },
    { date: '2027-06-18', name: 'Juneteenth' },
    { date: '2027-07-05', name: 'Independence Day' },
    { date: '2027-09-06', name: 'Labor Day' },
    { date: '2027-10-11', name: 'Columbus Day' },
    { date: '2027-11-11', name: 'Veterans Day' },
    { date: '2027-11-25', name: 'Thanksgiving' },
    { date: '2027-12-24', name: 'Christmas' },
    { date: '2027-12-31', name: "New Year's Day, observed" },
  ],
}

/** The trader's own numbers on the 2027 calendar. */
export const compoundPlan = (settings: CompoundSettings): CompoundPlan => ({ ...COMPOUND_2027, ...settings })

export interface CompoundRow {
  /** The day itself, or the first day of the month, or the last day of the week. */
  date: ISODate
  /** Trading day number, counting from 1; the last one of a week or month. */
  day: number
  /** On single days, earnings and reinvested keep fractions of a cent: round them to show them. */
  earnings: number
  reinvested: number
  cashOut: number
  /** Everything reinvested since the start. */
  accumulated: number
  balance: number
}

/** One row per trading day, from the start date on. */
export function compoundDays(plan: CompoundPlan): CompoundRow[] {
  const closed = new Set(plan.holidays.map((holiday) => holiday.date))
  const rows: CompoundRow[] = []
  // Same rounding as the source table: everything is carried exact except the cash paid out.
  let balance = plan.startBalance
  for (let date = plan.startDate; date <= plan.endDate; date = addDays(date, 1)) {
    if (weekday(date) % 6 === 0 || closed.has(date)) continue
    const earnings = (balance * plan.dailyPct) / 100
    const reinvested = (earnings * plan.reinvestPct) / 100
    balance += reinvested
    rows.push({
      date,
      day: rows.length + 1,
      earnings,
      reinvested,
      cashOut: cents(earnings - reinvested),
      accumulated: cents(balance - plan.startBalance),
      balance: cents(balance),
    })
  }
  return rows
}

export function groupCompound(rows: CompoundRow[], by: 'week' | 'month'): CompoundRow[] {
  const groups = new Map<ISODate, CompoundRow[]>()
  for (const row of rows) {
    const key = by === 'week' ? endOfWeek(row.date) : startOfMonth(row.date)
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups].map(([date, items]) => ({ ...items.at(-1)!, ...compoundTotals(items), date }))
}

export function compoundTotals(rows: CompoundRow[]) {
  return {
    earnings: sum(rows.map((row) => row.earnings)),
    reinvested: sum(rows.map((row) => row.reinvested)),
    cashOut: sum(rows.map((row) => row.cashOut)),
  }
}

export interface CompoundGoal {
  amount: number
  /** The day the table closes at or above the amount; null when it does not get there. */
  row: CompoundRow | null
}

/** Where the list of goals ends: the final goal, or ten steps on if the compound starts above it. */
export const compoundTop = (startBalance: number, step: number, finalGoal: number): number =>
  finalGoal > startBalance ? finalGoal : (Math.floor(startBalance / step) + 10) * step

/** Every `step` dollars from the starting capital up to `top`, which always closes the list. */
export function compoundGoals(rows: CompoundRow[], startBalance: number, step: number, top: number): CompoundGoal[] {
  const amounts: number[] = []
  for (let amount = (Math.floor(startBalance / step) + 1) * step; amount < top; amount += step) amounts.push(amount)
  return [...amounts, top].map((amount) => ({
    amount,
    row: rows.find((row) => row.balance >= amount) ?? null,
  }))
}
