import { cents } from './money'
import type { DayTargets, ISODate, LevelConfig, LevelOverride, Settings, Workspace } from './types'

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

export const MAX_LEVELS = 12

/**
 * Inserts a level in its place by threshold, copying trades and size from the level below it.
 * Its temporary id is negative, so it can't be mistaken for an existing level until it is saved.
 */
export function insertLevel(levels: LevelConfig[], threshold: number): LevelConfig[] {
  const model = levelForCapital(levels, threshold)
  const id = Math.min(0, ...levels.map((level) => level.id)) - 1
  return [...levels, { ...model, id, threshold }].sort((a, b) => a.threshold - b.threshold)
}

/**
 * Applies edited settings. Levels are numbered by position again, so manual level choices follow
 * their level to its new number, or go back to automatic if it was removed.
 */
export function applySettings(workspace: Workspace, settings: Settings): Workspace {
  const renumbered = new Map(settings.levels.map((level, index) => [level.id, index + 1]))
  return {
    ...workspace,
    settings: { ...settings, levels: settings.levels.map((level, index) => ({ ...level, id: index + 1 })) },
    levelOverrides: workspace.levelOverrides.map((item) => ({
      ...item,
      levelId: item.levelId === null ? null : (renumbered.get(item.levelId) ?? null),
    })),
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
