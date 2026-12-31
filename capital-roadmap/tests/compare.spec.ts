import { describe, expect, it } from 'vitest'
import { comparePaths, pointsUpTo } from '../src/domain/compare'
import { compoundTotals } from '../src/domain/compound'
import { emptyWorkspace } from '../src/domain/defaults'
import { buildLedger, currentSession } from '../src/domain/ledger'
import { forecastGoals } from '../src/domain/projection'
import type { DailyRecord, Settings } from '../src/domain/types'
import { leadText } from '../src/lib/format'
import { record } from './helpers'

const ledgerOf = (settings: Partial<Settings>, records: DailyRecord[] = []) => {
  const base = emptyWorkspace()
  return buildLedger({ ...base, records, settings: { ...base.settings, ...settings } })
}
const compound = { startBalance: 18_000, dailyPct: 2, reinvestPct: 95, startDate: '2027-01-04' }
const FIRST = '2027-01-04'

describe('the plan beside the compound', () => {
  const ledger = ledgerOf({ startingBalance: 5_500, compound })
  const result = comparePaths(ledger, FIRST)

  it('uses the same dates as the forecast and the compound table', () => {
    const { goals } = forecastGoals(ledger, currentSession(ledger, FIRST), FIRST)
    expect(result.levels.map((item) => item.plan)).toEqual(
      goals.map(({ atPlan }) => ({ kind: 'day', date: atPlan!.date, days: atPlan!.tradingDays })),
    )
    for (const { amount, compound: arrival, results } of result.levels) {
      const row = result.compound.find((item) => item.balance >= amount)!
      expect(arrival).toEqual({ kind: 'day', date: row.date, days: row.day })
      expect(results).toEqual({ kind: 'none' })
    }
    expect(result.latest).toBeNull()
  })
  it('says who is first', () => {
    const [first] = result.levels
    expect(first!.compoundLead).toBeGreaterThan(0)
    expect(leadText(first!)).toMatch(/^Compound, \d+ days sooner$/)
    expect(leadText({ ...first!, compoundLead: -1 })).toBe('Your plan, 1 day sooner')
    expect(leadText({ ...first!, compoundLead: 0 })).toBe('Same day')
  })
  it('adds up what is left and what is taken out by the end of 2027', () => {
    const { end, plan, points } = result
    expect(end.date).toBe(result.compound.at(-1)!.date)
    expect(end.compound).toEqual({
      balance: result.compound.at(-1)!.balance,
      takenOut: compoundTotals(result.compound).cashOut,
    })
    // Half of every target is taken out, so what stays grew by the same amount.
    expect(end.plan!.takenOut).toBe(end.plan!.balance - 5_500)
    expect(end.plan!.takenOut).toBe(plan.reduce((total, day) => total + day.targets.withdrawal, 0))
    expect(points.at(-1)).toMatchObject({ planOut: end.plan!.takenOut, compoundOut: end.compound.takenOut })
  })
  it('stops the plan and the compound at the goal', () => {
    const goal = pointsUpTo(result, 80_000)
    for (const key of ['plan', 'compound'] as const) {
      const values = goal.map((point) => point[key]).filter((value) => value !== null)
      expect(values.at(-1)).toBeGreaterThanOrEqual(80_000)
      expect(values.at(-2)).toBeLessThan(80_000)
    }
  })
  it('adds the results as they are, without moving the plan', () => {
    const records = [record(FIRST, 1_200, 600), record('2027-01-05', -600), record('2027-01-06', 900, 450)]
    const now = comparePaths(ledgerOf({ startingBalance: 5_500, compound }, records), '2027-01-06')
    expect(now.plan).toEqual(result.plan)
    expect(now.points.flatMap((point) => point.results ?? [])).toEqual([6_100, 5_500, 5_950])
    expect(now.latest).toEqual({ date: '2027-01-06', balance: 5_950, plan: 7_300 })
    expect(now.levels[0]!.results.kind).toBe('estimate')
    expect(now.levels.map((item) => item.plan)).toEqual(result.levels.map((item) => item.plan))
  })
  it('starts the plan on the start date, however late the first result', () => {
    const late = ledgerOf({ startingBalance: 5_500, compound, startDate: '2027-01-01' }, [record('2027-02-01', 500)])
    expect(comparePaths(late, '2027-02-01').plan[0]!.date).toBe(FIRST)
    // A history from before 2027 still reaches the end of it.
    const long = comparePaths(ledgerOf({ compound }, [record('2026-03-02', 500)]), '2026-03-02')
    expect(long.plan[0]!.date).toBe('2026-03-02')
    expect(long.end.plan).not.toBeNull()
    expect(long.plan.at(-1)!.date > long.end.date || long.plan.at(-1)!.date === long.end.date).toBe(true)
  })
  it('handles levels already held, already reached and out of range', () => {
    const slow = { ...compound, startBalance: 25_000, dailyPct: 0.1 }
    const done = comparePaths(ledgerOf({ startingBalance: 5_500, compound: slow }, [record(FIRST, 26_000)]), FIRST)
    expect(done.levels[0]).toMatchObject({ results: { kind: 'reached', date: FIRST }, compound: { kind: 'start' }, compoundLead: null })
    expect(leadText(done.levels[0]!)).toBe('Compound')
    expect(done.levels.at(-1)!.compound).toEqual({ kind: 'never' })
    expect(leadText(done.levels.at(-1)!)).toBe('Your plan')
    const losing = comparePaths(ledgerOf({ startingBalance: 5_500, compound }, [record(FIRST, -600)]), FIRST)
    expect(losing.levels[0]!.results).toEqual({ kind: 'never' })
  })
})
