import { COMPOUND_2027 } from './compound'
import { emptyPropFirms } from './propFirms'
import type { CompoundSettings, Settings, Workspace } from './types'

export const DEFAULT_COMPOUND: CompoundSettings = {
  startBalance: COMPOUND_2027.startBalance,
  startDate: COMPOUND_2027.startDate,
  dailyPct: COMPOUND_2027.dailyPct,
  reinvestPct: COMPOUND_2027.reinvestPct,
}

export const DEFAULT_SETTINGS: Settings = {
  startDate: null,
  startingBalance: 20_000,
  planStart: null,
  profitPerTradePerMini: 400,
  lossMultiplier: 2,
  tradingDaysPerWeek: 5,
  tradingDaysPerMonth: 20,
  tradingDaysPerYear: 242,
  levels: [
    { id: 1, threshold: 20_000, tradesPerDay: 3, minis: 1, unit: 'mini', reinvestPct: 50 },
    { id: 2, threshold: 30_000, tradesPerDay: 4, minis: 1, unit: 'mini', reinvestPct: 50 },
    { id: 3, threshold: 40_000, tradesPerDay: 5, minis: 1, unit: 'mini', reinvestPct: 50 },
    { id: 4, threshold: 50_000, tradesPerDay: 5, minis: 2, unit: 'mini', reinvestPct: 50 },
  ],
  finalGoal: 80_000,
  compound: DEFAULT_COMPOUND,
}

export function emptyWorkspace(): Workspace {
  return {
    settings: structuredClone(DEFAULT_SETTINGS),
    records: [],
    adjustments: [],
    levelOverrides: [],
    propFirms: emptyPropFirms(),
  }
}
