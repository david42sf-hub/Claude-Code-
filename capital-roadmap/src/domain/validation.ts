import { COMPOUND_2027 } from './compound'
import { isISODate } from './dates'
import { DEFAULT_COMPOUND } from './defaults'
import { cents } from './money'
import type {
  BalanceAdjustment,
  CompoundSettings,
  DailyRecord,
  ISODate,
  LevelConfig,
  LevelOverride,
  Settings,
  Workspace,
} from './types'

export type Result<T> = { ok: true; value: T } | { ok: false; errors: string[] }

export const MAX_AMOUNT = 100_000_000
export const MAX_NOTE_LENGTH = 140

type Fields = Record<string, unknown>
const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_AMOUNT

export type SettingsErrors = Record<string, string>

/** More than this a day outgrows any real account within the year. */
const MAX_COMPOUND_PCT = 10

export function validateCompound(compound: CompoundSettings): SettingsErrors {
  const errors: SettingsErrors = {}
  const { startBalance, startDate, dailyPct, reinvestPct } = compound
  if (!isAmount(startBalance) || startBalance <= 0) errors.startBalance = 'Enter an amount above zero.'
  if (!isAmount(dailyPct) || dailyPct <= 0 || dailyPct > MAX_COMPOUND_PCT)
    errors.dailyPct = `Enter a percentage above 0, up to ${MAX_COMPOUND_PCT}.`
  if (!isAmount(reinvestPct) || reinvestPct < 0 || reinvestPct > 100)
    errors.reinvestPct = 'Enter a percentage from 0 to 100.'
  // Market holidays are only known for this year, and the last days of it are closed.
  if (!isISODate(startDate) || startDate < COMPOUND_2027.startDate || startDate > '2027-12-30')
    errors.startDate = 'Enter a date from Jan 1 to Dec 30, 2027.'
  return errors
}

/** Field name → message. Level fields use `levels.<index>.<field>`. */
export function validateSettings(settings: Settings): SettingsErrors {
  const errors: SettingsErrors = {}
  const positive = (key: keyof Settings) => {
    const value = settings[key]
    if (!isAmount(value) || value <= 0) errors[key] = 'Enter an amount above zero.'
  }
  const wholeWithin = (key: keyof Settings, max: number) => {
    const value = settings[key]
    if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > max)
      errors[key] = `Enter a whole number from 1 to ${max}.`
  }
  if (settings.startDate !== null && !isISODate(settings.startDate))
    errors.startDate = 'Enter a valid date.'
  positive('startingBalance')
  positive('profitPerTradePerMini')
  positive('lossMultiplier')
  wholeWithin('tradingDaysPerWeek', 7)
  wholeWithin('tradingDaysPerMonth', 31)
  wholeWithin('tradingDaysPerYear', 366)
  if (!isAmount(settings.withdrawalPct) || settings.withdrawalPct < 0 || settings.withdrawalPct > 100)
    errors.withdrawalPct = 'Enter a percentage from 0 to 100.'

  settings.levels.forEach((level, index) => {
    const previous = settings.levels[index - 1]
    if (!isAmount(level.threshold) || level.threshold <= 0)
      errors[`levels.${index}.threshold`] = 'Enter an amount above zero.'
    else if (previous && level.threshold <= previous.threshold)
      errors[`levels.${index}.threshold`] = `Must be above Level ${previous.id}.`
    for (const field of ['tradesPerDay', 'minis'] as const)
      if (!Number.isInteger(level[field]) || level[field] < 1 || level[field] > 1000)
        errors[`levels.${index}.${field}`] = 'Enter a whole number, 1 or more.'
  })
  const last = settings.levels.at(-1)
  if (!isAmount(settings.finalGoal) || (last && settings.finalGoal <= last.threshold))
    errors.finalGoal = `Must be above the last level's threshold.`
  for (const [key, message] of Object.entries(validateCompound(settings.compound)))
    errors[`compound.${key}`] = message
  return errors
}

function parseSettings(input: unknown, errors: string[]): Settings | null {
  if (!isObject(input) || !Array.isArray(input.levels) || input.levels.length === 0) {
    errors.push('Settings are missing or incomplete.')
    return null
  }
  const levels = input.levels.map((raw, index): LevelConfig => {
    const level = isObject(raw) ? raw : {}
    return {
      id: index + 1,
      threshold: level.threshold as number,
      tradesPerDay: level.tradesPerDay as number,
      minis: level.minis as number,
    }
  })
  // Data saved before the compound table could be edited uses the original one.
  const compound = input.compound === undefined ? DEFAULT_COMPOUND : isObject(input.compound) ? input.compound : {}
  const settings: Settings = {
    // Data saved before this field existed has no start date.
    startDate: (input.startDate ?? null) as ISODate | null,
    startingBalance: input.startingBalance as number,
    profitPerTradePerMini: input.profitPerTradePerMini as number,
    withdrawalPct: input.withdrawalPct as number,
    lossMultiplier: input.lossMultiplier as number,
    tradingDaysPerWeek: input.tradingDaysPerWeek as number,
    tradingDaysPerMonth: input.tradingDaysPerMonth as number,
    tradingDaysPerYear: input.tradingDaysPerYear as number,
    levels,
    finalGoal: input.finalGoal as number,
    compound: {
      startBalance: compound.startBalance as number,
      startDate: compound.startDate as ISODate,
      dailyPct: compound.dailyPct as number,
      reinvestPct: compound.reinvestPct as number,
    },
  }
  const problems = Object.entries(validateSettings(settings))
  errors.push(...problems.map(([field, message]) => `Settings, ${field}: ${message}`))
  return problems.length ? null : settings
}

/** Rules shared by the entry form, CSV import and backup restore. */
export function recordProblem(record: Omit<DailyRecord, 'id'>): string | null {
  if (!isISODate(record.date)) return 'The date is not valid.'
  if (!isAmount(record.grossPnl)) return 'The result is not a valid amount.'
  if (!isAmount(record.withdrawal) || record.withdrawal < 0)
    return 'The withdrawal must be zero or more.'
  if (record.withdrawal > 0 && record.grossPnl <= 0)
    return 'A withdrawal can only be recorded on a profitable day.'
  if (record.note.length > MAX_NOTE_LENGTH)
    return `The note is longer than ${MAX_NOTE_LENGTH} characters.`
  return null
}

const newId = () => globalThis.crypto.randomUUID()

/** Validates data from storage or a backup file before anything trusts it. */
export function parseWorkspace(input: unknown): Result<Workspace> {
  if (!isObject(input)) return { ok: false, errors: ['The data is not a workspace.'] }
  const errors: string[] = []
  const settings = parseSettings(input.settings, errors)
  const list = (key: string): unknown[] => {
    const value = input[key]
    if (value === undefined) return []
    if (Array.isArray(value)) return value
    errors.push(`"${key}" is not a list.`)
    return []
  }

  const seen = new Set<string>()
  const records = list('records').map((raw, index): DailyRecord => {
    const fields = isObject(raw) ? raw : {}
    const record: DailyRecord = {
      id: typeof fields.id === 'string' && fields.id ? fields.id : newId(),
      date: fields.date as string,
      grossPnl: fields.grossPnl as number,
      withdrawal: fields.withdrawal as number,
      note: typeof fields.note === 'string' ? fields.note : '',
    }
    const problem = recordProblem(record)
    if (problem) errors.push(`Record ${index + 1}: ${problem}`)
    else if (seen.has(record.date)) errors.push(`Record ${index + 1}: ${record.date} is repeated.`)
    seen.add(record.date)
    return record
  })
  const adjustments = list('adjustments').map((raw, index): BalanceAdjustment => {
    const fields = isObject(raw) ? raw : {}
    if (!isISODate(fields.date) || !isAmount(fields.amount))
      errors.push(`Adjustment ${index + 1} has an invalid date or amount.`)
    return {
      id: typeof fields.id === 'string' && fields.id ? fields.id : newId(),
      date: fields.date as string,
      amount: fields.amount as number,
      note: typeof fields.note === 'string' ? fields.note.slice(0, MAX_NOTE_LENGTH) : '',
    }
  })
  const levelOverrides = list('levelOverrides').map((raw, index): LevelOverride => {
    const fields = isObject(raw) ? raw : {}
    const known =
      fields.levelId === null || settings?.levels.some((level) => level.id === fields.levelId)
    if (!isISODate(fields.from) || (settings && !known))
      errors.push(`Level change ${index + 1} is not valid.`)
    return { from: fields.from as string, levelId: fields.levelId as number | null }
  })

  if (errors.length || !settings) return { ok: false, errors }
  return {
    ok: true,
    value: {
      settings,
      records: records
        .map((r) => ({ ...r, grossPnl: cents(r.grossPnl), withdrawal: cents(r.withdrawal) }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      adjustments,
      levelOverrides,
    },
  }
}
