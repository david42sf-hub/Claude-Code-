import { COMPOUND_2027 } from './compound'
import { isISODate } from './dates'
import { DEFAULT_COMPOUND } from './defaults'
import { MAX_LEVELS } from './levels'
import { cents } from './money'
import { emptyPropFirms } from './propFirms'
import type {
  BalanceAdjustment,
  CompoundSettings,
  ContractUnit,
  DailyRecord,
  ISODate,
  LevelConfig,
  LevelOverride,
  PropAccount,
  PropFirms,
  PropMetric,
  PropMoney,
  PropMoneyKind,
  PropStatus,
  PropStep,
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

const UNITS: ContractUnit[] = ['mini', 'micro']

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
  const { planStart } = settings
  if (planStart !== null && !(isObject(planStart) && isISODate(planStart.date) && isAmount(planStart.balance) && planStart.balance > 0))
    errors.planStart = 'Enter a valid date and balance.'
  positive('startingBalance')
  positive('profitPerTradePerMini')
  positive('maxLossTargets')
  wholeWithin('tradingDaysPerWeek', 7)
  wholeWithin('tradingDaysPerMonth', 31)
  wholeWithin('tradingDaysPerYear', 366)

  if (settings.levels.length > MAX_LEVELS) errors.levels = `Use up to ${MAX_LEVELS} levels.`
  settings.levels.forEach((level, index) => {
    const previous = settings.levels[index - 1]
    if (!isAmount(level.threshold) || level.threshold <= 0)
      errors[`levels.${index}.threshold`] = 'Enter an amount above zero.'
    else if (previous && level.threshold <= previous.threshold)
      errors[`levels.${index}.threshold`] = `Must be above Level ${index}.`
    for (const field of ['tradesPerDay', 'minis'] as const)
      if (!Number.isInteger(level[field]) || level[field] < 1 || level[field] > 1000)
        errors[`levels.${index}.${field}`] = 'Enter a whole number, 1 or more.'
    if (!isAmount(level.reinvestPct) || level.reinvestPct < 0 || level.reinvestPct > 100)
      errors[`levels.${index}.reinvestPct`] = 'Enter a percentage from 0 to 100.'
    if (!UNITS.includes(level.unit)) errors[`levels.${index}.unit`] = 'Choose minis or micros.'
  })
  const last = settings.levels.at(-1)
  if (!isAmount(settings.finalGoal) || (last && settings.finalGoal <= last.threshold))
    errors.finalGoal = `Must be above the last level's threshold.`
  for (const [key, message] of Object.entries(validateCompound(settings.compound)))
    errors[`compound.${key}`] = message
  return errors
}

/**
 * The limit used to be a multiple of the reinvestment. The same limit, as a multiple of the gross
 * profit, comes from the share that was reinvested: half of it unless the data says otherwise.
 */
function olderMaxLoss({ lossMultiplier, withdrawalPct }: Record<string, unknown>): number | undefined {
  if (typeof lossMultiplier !== 'number') return undefined
  const reinvested = typeof withdrawalPct === 'number' && withdrawalPct < 100 ? 100 - withdrawalPct : 50
  return Number(((lossMultiplier * reinvested) / 100).toFixed(6))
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
      // Data saved before micros existed is all in minis.
      unit: (level.unit ?? 'mini') as ContractUnit,
      // Data saved before each level had its own share has one withdrawal for all of them.
      reinvestPct: (level.reinvestPct ??
        (typeof input.withdrawalPct === 'number' ? 100 - input.withdrawalPct : undefined)) as number,
    }
  })
  // Data saved before the compound table could be edited uses the original one.
  const compound = input.compound === undefined ? DEFAULT_COMPOUND : isObject(input.compound) ? input.compound : {}
  const settings: Settings = {
    // Data saved before this field existed has no start date.
    startDate: (input.startDate ?? null) as ISODate | null,
    startingBalance: input.startingBalance as number,
    planStart: isObject(input.planStart)
      ? { date: input.planStart.date as ISODate, balance: input.planStart.balance as number }
      : ((input.planStart ?? null) as null),
    profitPerTradePerMini: input.profitPerTradePerMini as number,
    maxLossTargets: (input.maxLossTargets ?? olderMaxLoss(input)) as number,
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

const isOptionalDate = (value: unknown): value is ISODate | null => value === null || isISODate(value)
const isOptionalPositive = (value: unknown): value is number | null =>
  value === null || (isAmount(value) && value > 0)
export const MAX_NAME_LENGTH = 60
const isName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_NAME_LENGTH

const PROP_STATUS: PropStatus[] = ['evaluation', 'funded', 'failed', 'closed']
const PROP_KINDS: PropMoneyKind[] = ['evaluation', 'activation', 'reset', 'subscription', 'other', 'payout']
const PROP_METRICS: PropMetric[] = ['funded', 'capital', 'collected', 'net', 'manual']

/** Rules shared by the prop firm forms and stored data. */
export function propAccountProblem(account: PropAccount): string | null {
  const { status, startedOn, fundedOn, endedOn } = account
  if (!isName(account.firm)) return 'Enter the name of the firm.'
  if (!isAmount(account.size) || account.size <= 0) return 'Enter an account size above zero.'
  if (!PROP_STATUS.includes(status)) return 'The status is not valid.'
  if (!isISODate(startedOn)) return 'Enter the start date.'
  if (!isOptionalDate(fundedOn) || !isOptionalDate(endedOn)) return 'A date is not valid.'
  if (status === 'funded' && !fundedOn) return 'Enter the date it was funded.'
  if (status === 'evaluation' && fundedOn) return 'An evaluation has no funded date yet.'
  const ended = status === 'failed' || status === 'closed'
  if (ended && !endedOn) return 'Enter the date it ended.'
  if (!ended && endedOn) return 'An open account has no end date.'
  if (fundedOn && fundedOn < startedOn) return 'It cannot be funded before it started.'
  if (endedOn && endedOn < (fundedOn ?? startedOn)) return 'It cannot end before it started or was funded.'
  if (!isAmount(account.result)) return 'The result is not a valid amount.'
  if (!isOptionalPositive(account.profitTarget)) return 'The profit target must be above zero.'
  if (!isOptionalPositive(account.maxLoss)) return 'The maximum loss must be above zero.'
  if (account.contracts !== null && (!Number.isInteger(account.contracts) || !isOptionalPositive(account.contracts)))
    return 'Contracts must be a whole number, 1 or more.'
  if (!UNITS.includes(account.unit)) return 'Choose minis or micros.'
  return null
}

export function propMoneyProblem(item: PropMoney): string | null {
  if (!isISODate(item.date)) return 'The date is not valid.'
  if (!PROP_KINDS.includes(item.kind)) return 'The type is not valid.'
  if (!isAmount(item.amount) || item.amount <= 0) return 'Enter an amount above zero.'
  return null
}

export function propStepProblem(step: PropStep): string | null {
  if (!isName(step.title)) return 'Enter a name for the step.'
  if (!PROP_METRICS.includes(step.metric)) return 'The goal type is not valid.'
  if (step.metric !== 'manual' && (!isAmount(step.target) || step.target <= 0))
    return 'Enter a goal above zero.'
  if (step.metric === 'funded' && !Number.isInteger(step.target)) return 'Enter a whole number of accounts.'
  if (!isOptionalDate(step.dueOn) || !isOptionalDate(step.doneOn)) return 'A date is not valid.'
  return null
}

function parsePropFirms(input: unknown, errors: string[]): PropFirms {
  // Data saved before this section existed has none.
  if (input === undefined) return emptyPropFirms()
  const book = isObject(input) ? input : {}
  const read = <T extends { id: string }>(key: keyof PropFirms, name: string, build: (fields: Fields) => T, problem: (item: T) => string | null): T[] => {
    const value = book[key]
    if (!Array.isArray(value)) {
      errors.push(`Prop firms: "${key}" is not a list.`)
      return []
    }
    const ids = new Set<string>()
    return value.map((raw, index) => {
      const item = build(isObject(raw) ? raw : {})
      const found = !item.id || ids.has(item.id) ? 'The identifier is missing or repeated.' : problem(item)
      if (found) errors.push(`Prop firm ${name} ${index + 1}: ${found}`)
      ids.add(item.id)
      return item
    })
  }
  const id = (fields: Fields) => (typeof fields.id === 'string' ? fields.id : '')
  const note = (fields: Fields) => (typeof fields.note === 'string' ? fields.note.slice(0, MAX_NOTE_LENGTH) : '')
  const accounts = read<PropAccount>('accounts', 'account', (fields) => ({
    id: id(fields),
    firm: fields.firm as string,
    size: fields.size as number,
    status: fields.status as PropStatus,
    startedOn: fields.startedOn as ISODate,
    fundedOn: (fields.fundedOn ?? null) as ISODate | null,
    endedOn: (fields.endedOn ?? null) as ISODate | null,
    result: fields.result as number,
    profitTarget: (fields.profitTarget ?? null) as number | null,
    maxLoss: (fields.maxLoss ?? null) as number | null,
    contracts: (fields.contracts ?? null) as number | null,
    unit: (fields.unit ?? 'mini') as ContractUnit,
    note: note(fields),
  }), propAccountProblem)
  const known = new Set<unknown>([null, ...accounts.map((account) => account.id)])
  return {
    accounts,
    money: read<PropMoney>('money', 'payment', (fields) => ({
      id: id(fields),
      date: fields.date as ISODate,
      accountId: (fields.accountId ?? null) as string | null,
      kind: fields.kind as PropMoneyKind,
      amount: fields.amount as number,
      note: note(fields),
    }), (item) => (known.has(item.accountId) ? propMoneyProblem(item) : 'Its account does not exist.')),
    steps: read<PropStep>('steps', 'step', (fields) => ({
      id: id(fields),
      title: fields.title as string,
      metric: fields.metric as PropMetric,
      target: (fields.target ?? 0) as number,
      dueOn: (fields.dueOn ?? null) as ISODate | null,
      doneOn: (fields.doneOn ?? null) as ISODate | null,
    }), propStepProblem),
  }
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

  const propFirms = parsePropFirms(input.propFirms, errors)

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
      propFirms,
    },
  }
}
