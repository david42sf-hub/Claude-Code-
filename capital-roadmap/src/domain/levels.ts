import { cents } from './money'
import type { DayTargets, ISODate, LevelConfig, LevelOverride, Settings } from './types'

type TargetInputs = Pick<Settings, 'profitPerTradePerMini' | 'withdrawalPct' | 'lossMultiplier'>

/** Every daily parameter of a level follows from trades, minis and three settings. */
export function targetsFor(level: LevelConfig, settings: TargetInputs): DayTargets {
  const grossProfit = cents(level.tradesPerDay * level.minis * settings.profitPerTradePerMini)
  const withdrawal = cents((grossProfit * settings.withdrawalPct) / 100)
  const reinvestment = cents(grossProfit - withdrawal)
  return {
    grossProfit,
    withdrawal,
    reinvestment,
    maxLoss: cents(reinvestment * settings.lossMultiplier),
  }
}

/** Highest level whose threshold the capital has reached; Level 1 below the first one. */
export function levelForCapital(levels: readonly LevelConfig[], capital: number): LevelConfig {
  let active = levels[0]!
  for (const level of levels) if (capital >= level.threshold) active = level
  return active
}

/** The manual choice in force on a date, or null when the level is automatic. */
export function overrideOn(
  settings: Settings,
  overrides: readonly LevelOverride[],
  date: ISODate,
): LevelConfig | null {
  let current: LevelOverride | null = null
  for (const item of overrides) {
    if (item.from <= date && (!current || item.from >= current.from)) current = item
  }
  return settings.levels.find((level) => level.id === current?.levelId) ?? null
}
