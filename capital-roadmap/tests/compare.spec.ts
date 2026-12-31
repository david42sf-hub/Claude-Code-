import { describe, expect, it } from 'vitest'
import { comparePaths, pathPoints } from '../src/domain/compare'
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
      goals.map(({ atPlan }) => ({ kind: 'ahead', date: atPlan!.date, days: atPlan!.tradingDays })),
    )
    for (const { amount, compound: arrival } of result.levels) {
      const row = result.compound.find((item) => item.balance >= amount)!
      expect(arrival).toEqual({ kind: 'ahead', date: row.date, days: row.day })
    }
  })
  it('says who is first', () => {
    const [first] = result.levels
    expect(first!.compoundLead).toBeGreaterThan(0)
    expect(leadText(first!)).toMatch(/^Compound, \d+ days sooner$/)
    expect(leadText({ ...first!, compoundLead: -1 })).toBe('Your plan, 1 day sooner')
    expect(leadText({ ...first!, compoundLead: 0 })).toBe('Same day')
  })
  it('covers all of 2027, or stops each path at the goal', () => {
    const all = pathPoints(result)
    expect(all.at(-1)).toMatchObject({ date: result.compound.at(-1)!.date, compound: result.compound.at(-1)!.balance })
    expect(all.at(-1)!.plan).not.toBeNull()
    const goal = pathPoints(result, 80_000)
    for (const key of ['plan', 'compound'] as const) {
      const values = goal.map((point) => point[key]).filter((value) => value !== null)
      expect(values.at(-1)).toBeGreaterThanOrEqual(80_000)
      expect(values.at(-2)).toBeLessThan(80_000)
    }
  })
  it('handles levels already held, already reached and out of range', () => {
    const slow = { ...compound, startBalance: 25_000, dailyPct: 0.1 }
    const done = comparePaths(ledgerOf({ startingBalance: 5_500, compound: slow }, [record(FIRST, 26_000)]), FIRST)
    expect(done.levels[0]).toMatchObject({ plan: { kind: 'reached', date: FIRST }, compound: { kind: 'start' }, compoundLead: null })
    expect(leadText(done.levels[0]!)).toBe('Compound')
    expect(done.levels.at(-1)!.compound).toEqual({ kind: 'never' })
    expect(leadText(done.levels.at(-1)!)).toBe('Your plan')
    // Counted from the next session, once today has its result.
    const next = done.levels.find((item) => item.plan.kind === 'ahead')!.plan
    expect(next.kind === 'ahead' && next.date > FIRST && next.days >= 1).toBe(true)
  })
})
