import { withReinvestPct } from '../src/domain/levels'
import { describe, expect, it } from 'vitest'
import { isTradingDay, planByDay } from '../src/domain/dayPlan'
import { buildLedger, currentSession } from '../src/domain/ledger'
import { forecastGoals } from '../src/domain/projection'
import type { Workspace } from '../src/domain/types'
import { record, withRecords } from './helpers'

const planOf = (workspace: Workspace, today: string) => planByDay(buildLedger(workspace), today)
const on = (plan: ReturnType<typeof planByDay>, date: string) => plan.find((item) => item.date === date)

describe('day by day plan', () => {
  it('skips weekends and holidays', () => {
    expect(['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-18', '2027-01-19'].map((date) => isTradingDay(date, 5))).toEqual(
      [true, false, false, false, true],
    )
    expect(isTradingDay('2027-01-02', 6)).toBe(true)
  })
  it('gives every day ahead a target and a loss limit, one level at a time', () => {
    const plan = planOf(withRecords(record('2026-12-30', 3_052, 1_000)), '2026-12-31')
    expect(plan[0]).toMatchObject({ date: '2026-12-30', isAhead: false, closing: 22_052 })
    expect(plan[1]).toMatchObject({ date: '2026-12-31', isAhead: true, opening: 22_052, closing: 22_652 })
    expect(plan[1]!.targets).toMatchObject({ grossProfit: 1_200, maxLoss: 1_200 })
    expect(plan[2]!.date).toBe('2027-01-04')
    // 14 days of $600 kept reach $30,452; Level 2 starts the day after.
    expect(plan[14]).toMatchObject({ closing: 30_452, level: { id: 1 } })
    expect(plan[15]).toMatchObject({ level: { id: 2 }, isNewLevel: true })
    expect(plan.filter((item) => item.isNewLevel).map((item) => item.level.id)).toEqual([2, 3, 4])
  })
  it('agrees with the planned goal dates', () => {
    const ledger = buildLedger(withRecords(record('2026-12-30', 3_052, 1_000)))
    for (const today of ['2026-12-30', '2026-12-31', '2027-01-02']) {
      const { goals } = forecastGoals(ledger, currentSession(ledger, today), today)
      const plan = planByDay(ledger, today)
      expect(goals).toHaveLength(4)
      for (const { amount, atPlan } of goals)
        expect(plan.find((item) => item.closing! >= amount)?.date).toBe(atPlan?.date)
    }
  })
  it('keeps the real level and limit of past days, recorded or not', () => {
    const plan = planOf(
      withRecords(record('2026-03-02', 12_000), record('2026-03-04', -500)),
      '2026-03-05',
    )
    expect(on(plan, '2026-03-02')).toMatchObject({ level: { id: 1 }, isAhead: false })
    expect(on(plan, '2026-03-03')).toMatchObject({ level: { id: 2 }, day: null, closing: null, opening: 32_000 })
    expect(on(plan, '2026-03-04')).toMatchObject({ level: { id: 2 }, closing: 31_500 })
    expect(on(plan, '2026-03-05')).toMatchObject({ level: { id: 2 }, isAhead: true, opening: 31_500 })
  })
  it('follows a level chosen by hand and stops when the goal is out of reach', () => {
    const manual = planOf({ ...withRecords(), levelOverrides: [{ from: '2026-03-03', levelId: 3 }] }, '2026-03-02')
    expect(manual.slice(0, 3).map((item) => item.level.id)).toEqual([1, 3, 3])
    const base = withRecords()
    const stuck = planOf({ ...base, settings: { ...base.settings, levels: withReinvestPct(base.settings.levels, 0) } }, '2026-03-02')
    expect(stuck).toHaveLength(260)
    expect(stuck[0]).toMatchObject({ date: '2026-03-02', isAhead: true })
  })
  it('covers through next month once the goal is reached', () => {
    const plan = planOf(withRecords(record('2026-03-02', 70_000)), '2026-03-03')
    expect(plan.at(-1)!.date).toBe('2026-04-30')
  })
})
