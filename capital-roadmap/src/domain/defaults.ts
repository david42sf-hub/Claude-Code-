import type { Settings, Workspace } from './types'

export const DEFAULT_SETTINGS: Settings = {
  startDate: null,
  startingBalance: 20_000,
  profitPerTradePerMini: 400,
  withdrawalPct: 50,
  lossMultiplier: 2,
  tradingDaysPerWeek: 5,
  tradingDaysPerMonth: 20,
  tradingDaysPerYear: 242,
  levels: [
    { id: 1, threshold: 20_000, tradesPerDay: 3, minis: 1 },
    { id: 2, threshold: 30_000, tradesPerDay: 4, minis: 1 },
    { id: 3, threshold: 40_000, tradesPerDay: 5, minis: 1 },
    { id: 4, threshold: 50_000, tradesPerDay: 5, minis: 2 },
  ],
  finalGoal: 80_000,
}

export function emptyWorkspace(): Workspace {
  return {
    settings: structuredClone(DEFAULT_SETTINGS),
    records: [],
    adjustments: [],
    levelOverrides: [],
  }
}
