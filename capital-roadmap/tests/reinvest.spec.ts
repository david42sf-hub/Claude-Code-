import { describe, expect, it } from 'vitest'
import { comparePaths } from '../src/domain/compare'
import { DEFAULT_SETTINGS, emptyWorkspace } from '../src/domain/defaults'
import { buildLedger, currentSession } from '../src/domain/ledger'
import { insertLevel, sharedReinvestPct, targetsFor, withReinvestPct } from '../src/domain/levels'
import { forecastGoals, simulate } from '../src/domain/projection'
import { parseWorkspace } from '../src/domain/validation'
import { withdrawnText } from '../src/lib/format'
import { record, withRecords } from './helpers'

const shares = (...values: number[]) => ({
  ...DEFAULT_SETTINGS,
  levels: DEFAULT_SETTINGS.levels.map((level, index) => ({ ...level, reinvestPct: values[index]! })),
})

describe('reinvested share of each level', () => {
  const settings = shares(80, 50, 25, 0)
  it('splits the target of each level and moves its loss limit', () => {
    expect(settings.levels.map((level) => targetsFor(level, settings))).toEqual([
      { grossProfit: 1_200, withdrawal: 240, reinvestment: 960, maxLoss: 1_920 },
      { grossProfit: 1_600, withdrawal: 800, reinvestment: 800, maxLoss: 1_600 },
      { grossProfit: 2_000, withdrawal: 1_500, reinvestment: 500, maxLoss: 1_000 },
      { grossProfit: 4_000, withdrawal: 4_000, reinvestment: 0, maxLoss: 0 },
    ])
  })
  it('is used by the plan and the projection as the account moves up', () => {
    const base = emptyWorkspace()
    const plan = comparePaths(buildLedger({ ...base, settings }), '2027-01-04').plan
    const upTo = plan.findIndex((day) => day.level.id === 2)
    expect(plan[0]).toMatchObject({ opening: 20_000, closing: 20_960 })
    expect(plan[upTo]!.closing! - plan[upTo]!.opening).toBe(800)
    const sim = simulate({ settings, startBalance: 20_000, days: upTo + 1 })
    expect(sim.final.balance).toBe(plan[upTo]!.closing)
    expect(sim.final.withdrawals).toBe(upTo * 240 + 800)
  })
  it('continues at the share really withdrawn, with the loss limits of the plan', () => {
    const run = (withdrawnPct: number | null) =>
      simulate({ settings, startBalance: 20_000, days: 1, withdrawnPct, scenario: { winRate: 0, winPct: 100, lossPct: 100 } })
    expect(run(10).final.balance).toBe(18_080)
    expect(run(null).final.balance).toBe(18_080)
    expect(simulate({ settings, startBalance: 20_000, days: 1, withdrawnPct: 10 }).final.withdrawals).toBe(120)
    const lost = buildLedger(withRecords(record('2026-03-02', -500)))
    expect(forecastGoals(lost, currentSession(lost, '2026-03-02'), '2026-03-02').pace!.withdrawnPct).toBeNull()
  })
  it('keeps the single withdrawal of older data in every level', () => {
    const base = emptyWorkspace()
    const older = {
      ...base,
      settings: { ...base.settings, withdrawalPct: 40, levels: base.settings.levels.map(({ reinvestPct: _, ...level }) => level) },
    }
    const parsed = parseWorkspace(older)
    expect(parsed).toEqual({ ok: true, value: { ...base, settings: shares(60, 60, 60, 60) } })
    expect(parseWorkspace({ ...base, settings })).toMatchObject({ ok: true, value: { settings } })
    const { withdrawalPct: _, ...neither } = older.settings
    expect(parseWorkspace({ ...base, settings: neither }).ok).toBe(false)
  })
  it('tells one share from several, and a new level copies the one below', () => {
    expect(sharedReinvestPct(settings.levels)).toBeNull()
    expect(sharedReinvestPct(withReinvestPct(settings.levels, 70))).toBe(70)
    expect(withdrawnText(settings.levels)).toBe('20% to 100%')
    expect(withdrawnText(withReinvestPct(settings.levels, 33.3))).toBe('66.7%')
    expect(insertLevel(settings.levels, 25_000)[1]).toMatchObject({ threshold: 25_000, reinvestPct: 80 })
  })
})
