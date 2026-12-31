import { describe, expect, it } from 'vitest'
import { planByDay, planToday } from '../src/domain/dayPlan'
import { buildLedger, currentSession } from '../src/domain/ledger'
import { forecastGoals } from '../src/domain/projection'
import { buildReport } from '../src/domain/report'
import type { Workspace } from '../src/domain/types'
import { parseWorkspace } from '../src/domain/validation'
import { record, withRecords } from './helpers'

const starting = (startDate: string | null, ...records: ReturnType<typeof record>[]): Workspace => {
  const base = withRecords(...records)
  return { ...base, settings: { ...base.settings, startDate } }
}

describe('start date', () => {
  const workspace = starting('2027-01-01', record('2026-12-30', 3_052, 1_000), record('2027-01-04', 1_200, 600))

  it('counts only what happens from that date on', () => {
    const ledger = buildLedger({
      ...workspace,
      adjustments: [{ id: 'a', date: '2026-12-31', amount: 900, note: '' }],
    })
    expect(ledger.days.map((day) => day.date)).toEqual(['2027-01-04'])
    expect(ledger).toMatchObject({ startingBalance: 20_000, balance: 20_600, netProfit: 1_200 })
    expect(buildLedger({ ...workspace, settings: { ...workspace.settings, startDate: null } }).days).toHaveLength(2)
  })
  it('waits on the first trading day until it arrives', () => {
    const { settings } = workspace
    expect(['2026-12-31', '2027-01-01', '2027-01-03', '2027-01-04', '2027-01-05'].map((day) => planToday(settings, day))).toEqual(
      ['2027-01-04', '2027-01-04', '2027-01-04', '2027-01-04', '2027-01-05'],
    )
    expect(planToday(starting(null).settings, '2026-12-31')).toBe('2026-12-31')
  })
  it('plans from the first trading day, with matching goal dates', () => {
    const ledger = buildLedger(starting('2027-01-01', record('2026-12-30', 3_052, 1_000)))
    const today = planToday(ledger.settings, '2026-12-31')
    const plan = planByDay(ledger, today)
    expect(plan[0]).toMatchObject({ date: '2027-01-04', opening: 20_000, closing: 20_600, isAhead: true })
    const { goals } = forecastGoals(ledger, currentSession(ledger, today), today)
    for (const { amount, atPlan } of goals)
      expect(plan.find((item) => item.closing! >= amount)?.date).toBe(atPlan?.date)
  })
  it('prints the calendar day and the start date on the report', () => {
    const ledger = buildLedger(workspace)
    const report = buildReport(workspace, ledger, '2027-01-04', false, '2026-12-31')
    expect(report.date).toBe('Dec 31, 2026')
    expect(report.sections[0]!.tables[0]!.rows).toContainEqual(['Start date', 'Fri, Jan 1, 2027'])
  })
  it('loads data saved without one and rejects a broken date', () => {
    const old = structuredClone(workspace) as unknown as { settings: Record<string, unknown> }
    delete old.settings.startDate
    expect(parseWorkspace(old)).toMatchObject({ ok: true, value: { settings: { startDate: null } } })
    expect(parseWorkspace(starting('2027-02-30')).ok).toBe(false)
  })
})
