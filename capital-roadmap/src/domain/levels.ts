import { cents } from './money'
import type { DayTargets, ISODate, LevelConfig, LevelOverride, Settings } from './types'

type TargetInputs = Pick<Settings, 'profitPerTradePerMini' | 'withdrawalPct' | 'lossMultiplier'>

/** A micro contract is a tenth of a mini. */
export const MICRO = 0.1

/** Profit target of one trade at this level's size. */
export const profitPerTrade = (level: LevelConfig, settings: Pick<Settings, 'profitPerTradePerMini'>) =>
  cents(level.minis * settings.profitPerTradePerMini * (level.unit === 'micro' ? MICRO : 1))

/** Every daily parameter of a level follows from trades, contracts and three settings. */
export function targetsFor(level: LevelConfig, settings: TargetInputs): DayTargets {
  const grossProfit = cents(level.tradesPerDay * profitPerTrade(level, settings))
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
