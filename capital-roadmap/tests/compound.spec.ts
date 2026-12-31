import { describe, expect, it } from 'vitest'
import { COMPOUND_2027, compoundDays, compoundGoals, compoundPlan, compoundTotals, groupCompound } from '../src/domain/compound'
import { planByDay, type PlanDay } from '../src/domain/dayPlan'
import { buildLedger } from '../src/domain/ledger'
import { cents, parseMoney } from '../src/domain/money'
import type { CompoundSettings, Workspace } from '../src/domain/types'
import { parseWorkspace } from '../src/domain/validation'
import { withRecords } from './helpers'
/** The table the trader supplied, untouched. */
import file from './fixtures/compound-2027.csv?raw'

const table = file
  .split(/\r?\n/)
  .map((line) => [...line.matchAll(/("[^"]*"|[^,]*),/g)].map((cell) => cell[1]!.replace(/"/g, '')))
const section = (header: string) => {
  const from = table.findIndex((row) => row[0] === header)
  const rows = table.slice(from + 1)
  return rows.slice(0, rows.findIndex((row) => row[0] === 'Total') + 1)
}
const money = (cell: string | undefined) => parseMoney(cell!)!
const days = compoundDays(COMPOUND_2027)

describe('compound plan', () => {
  it('reproduces every day of the source table to the cent', () => {
    const source = section('Day').filter((row) => /^[1-9]\d*$/.test(row[0]!))
    expect(source).toHaveLength(249)
    const label = (iso: string) =>
      new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'long', year: 'numeric' })
        .replace(/ (\w{3})\w* /, ' $1 ')
    expect(
      days.map((d) => [
        d.day,
        label(d.date),
        cents(d.earnings),
        cents(d.reinvested),
        d.accumulated,
        d.cashOut,
        d.balance,
      ]),
    ).toEqual(
      source.map((r) => [Number(r[0]), r[1], ...[4, 5, 6, 7, 8].map((column) => money(r[column]))]),
    )
  })
  it.each([
    ['week', 'Week end', 52],
    ['month', 'Month', 12],
  ] as const)('reproduces each %s', (by, header, count) => {
    const source = section(header).filter((row) => row[0] !== 'Total' && money(row[3]) > 0)
    expect(source).toHaveLength(count)
    expect(
      groupCompound(days, by).map((r) => [r.earnings, r.reinvested, r.accumulated, r.cashOut, r.balance]),
    ).toEqual(source.map((r) => [3, 4, 5, 6, 7].map((column) => money(r[column]))))
  })
  it('matches the source totals', () => {
    const total = section('Day').at(-1)!
    expect(compoundTotals(days)).toEqual({
      earnings: money(total[4]),
      reinvested: money(total[5]),
      cashOut: money(total[7]),
    })
    expect(days.at(-1)!.balance).toBe(money(total[8]))
  })
})

describe('editable compound', () => {
  const base = withRecords()
  const edited = (patch: Partial<CompoundSettings>): Workspace => ({
    ...base,
    settings: { ...base.settings, compound: { ...base.settings.compound, ...patch } },
  })
  it('recalculates the table from the trader’s numbers', () => {
    const plan = compoundPlan({ startBalance: 10_000, startDate: '2027-02-15', dailyPct: 1.5, reinvestPct: 50 })
    // February 15 is a holiday.
    expect(compoundDays(plan).slice(0, 2)).toMatchObject([
      { date: '2027-02-16', day: 1, earnings: 150, cashOut: 75, balance: 10_075 },
      { date: '2027-02-17', day: 2, balance: 10_150.56 },
    ])
    expect(compoundDays({ ...plan, startDate: '2027-01-04' })[0]!.date).toBe('2027-01-04')
  })
  it('shows its daily target beside the account target without changing it', () => {
    const original = planByDay(buildLedger(base), '2027-01-04')
    expect(original.slice(0, 2).map((item) => item.compound)).toEqual([400, 407.6])
    const other = planByDay(buildLedger(edited({ dailyPct: 3 })), '2027-01-04')
    expect(other[0]!.compound).toBe(600)
    const own = (plan: PlanDay[]) => plan.map(({ compound: _, ...rest }) => rest)
    expect(own(other)).toEqual(own(original))
    expect(planByDay(buildLedger(base), '2026-12-28')[0]!.compound).toBeNull()
  })
  it('keeps the edits, loads data saved without them and rejects bad values', () => {
    expect(parseWorkspace(edited({ dailyPct: 1 }))).toMatchObject({ value: { settings: { compound: { dailyPct: 1 } } } })
    const old = structuredClone(base) as unknown as { settings: Record<string, unknown> }
    delete old.settings.compound
    expect(parseWorkspace(old)).toMatchObject({ value: { settings: { compound: { dailyPct: 2, startBalance: 20_000 } } } })
    for (const bad of [{ dailyPct: 0 }, { dailyPct: 11 }, { reinvestPct: 101 }, { startBalance: -1 }, { startDate: '2028-01-03' }, { startDate: '' }])
      expect(parseWorkspace(edited(bad)).ok).toBe(false)
    expect(parseWorkspace({ settings: { ...base.settings, compound: 'x' } }).ok).toBe(false)
  })
})

describe('compound goals', () => {
  it('dates every step to the last day of the table, with the goal among them', () => {
    const goals = compoundGoals(days, 20_000, 10_000, [85_000])
    const last = days.at(-1)!
    expect(goals.slice(0, 8).map((goal) => goal.amount)).toEqual(
      [30_000, 40_000, 50_000, 60_000, 70_000, 80_000, 85_000, 90_000],
    )
    expect(goals[0]!.row).toMatchObject({ date: '2027-02-03', day: 22 })
    expect(goals.at(-1)).toEqual({ amount: last.balance, row: last })
    for (const { amount, row } of goals) {
      expect(row!.balance).toBeGreaterThanOrEqual(amount)
      expect(row!.balance - row!.reinvested).toBeLessThan(amount)
    }
  })
  it('starts above the capital and lists nothing twice', () => {
    expect(compoundGoals(days, 18_500, 1_000).slice(0, 2).map((goal) => goal.amount)).toEqual([19_000, 20_000])
    const goals = compoundGoals(days, 20_000, 10_000, [50_000, 20_000, 1e9])
    expect(new Set(goals.map((goal) => goal.amount)).size).toBe(goals.length)
    expect(goals.some((goal) => goal.amount === 20_000 || goal.amount === 1e9)).toBe(false)
  })
})
