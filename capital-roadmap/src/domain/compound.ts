import { addDays, endOfWeek, startOfMonth, weekday } from './dates'
import { cents, sum } from './money'
import type { ISODate } from './types'

export interface CompoundPlan {
  startBalance: number
  startDate: ISODate
  /** Last calendar day covered. */
  endDate: ISODate
  /** Return of every trading day, as % of the balance. */
  dailyPct: number
  /** Share of each day's earnings kept in the account; the rest is cashed out. */
  reinvestPct: number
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
    { date: '2027-12-31', name: "New Year's Day" },
  ],
}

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

/** One row per trading day. The start date only sets the capital; trading begins the day after. */
export function compoundDays(plan: CompoundPlan): CompoundRow[] {
  const closed = new Set(plan.holidays.map((holiday) => holiday.date))
  const rows: CompoundRow[] = []
  // Same rounding as the source table: everything is carried exact except the cash paid out.
  let balance = plan.startBalance
  for (let date = addDays(plan.startDate, 1); date <= plan.endDate; date = addDays(date, 1)) {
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
