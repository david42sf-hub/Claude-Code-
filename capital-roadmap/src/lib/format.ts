import { withdrawalPct } from '../domain/levels'
import { percentOf } from '../domain/money'
import { mediumDate } from '../domain/dates'
import type { LevelComparison, ResultArrival } from '../domain/compare'
import type { LevelConfig } from '../domain/types'

/** $1,200 · $1,200.50 · -$300. Cents appear only when there are any. */
export function usd(value: number): string {
  const digits = Number.isInteger(value) ? 0 : 2
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    // `|| 0` turns -0 into 0, so an absent loss never reads as "-$0".
  }).format(value || 0)
}

/** Whole dollars, for projections where cents would suggest false precision. */
export const usdRound = (value: number) => usd(Math.round(value))

export function signedUsd(value: number): string {
  return value > 0 ? `+${usd(value)}` : usd(value)
}

/** Compact axis label: $0, $500, $20K, $1.2M. */
export function axisUsd(value: number): string {
  if (Math.abs(value) < 10_000) return usd(value)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(value)
}

export function percent(value: number, digits = 1): string {
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: digits, signDisplay: 'negative' }).format(value)}%`
}

export function plural(count: number, noun: string): string {
  return `${count.toLocaleString('en-US')} ${noun}${count === 1 ? '' : 's'}`
}

/** Which path gets to a level first, and by how much: "Compound, 23 days sooner". */
export function leadText({ plan, compound, compoundLead }: LevelComparison): string {
  if (compoundLead !== null) {
    if (compoundLead === 0) return 'Same day'
    return `${compoundLead > 0 ? 'Compound' : 'Your plan'}, ${plural(Math.abs(compoundLead), 'day')} sooner`
  }
  const rank = { start: 0, day: 1, never: 2 }
  const difference = rank[plan.kind] - rank[compound.kind]
  return difference === 0 ? '—' : difference > 0 ? 'Compound' : 'Your plan'
}

/** When the recorded results get to a level. */
export function resultText(results: ResultArrival): string {
  if (results.kind === 'none') return '—'
  if (results.kind === 'start') return 'From the start'
  if (results.kind === 'never') return 'Not at this pace'
  return `${mediumDate(results.date)} (${results.kind === 'reached' ? 'reached' : 'estimated'})`
}

/** Rough length of a stretch: "3 days", "about 5 weeks", "about 7 months". */
export function roughTime(calendarDays: number): string {
  if (calendarDays < 6) return plural(calendarDays, 'day')
  const weeks = Math.round(calendarDays / 7)
  if (weeks <= 20) return `about ${plural(weeks, 'week')}`
  const months = Math.round(calendarDays / 30.44)
  if (months < 24) return `about ${plural(months, 'month')}`
  return `about ${(calendarDays / 365.25).toFixed(1).replace('.0', '')} years`
}

/** "1 mini", "5 micros". */
export const sizeOf = (level: Pick<LevelConfig, 'minis' | 'unit'>): string => plural(level.minis, level.unit)

export function signedPercent(value: number, digits = 1): string {
  const text = percent(value, digits)
  return value > 0 && text !== '0%' ? `+${text}` : text
}

/** One amount as a share of another; a dash when there is nothing to compare it with. */
export const shareOf = (part: number, whole: number, digits = 1): string =>
  whole > 0 ? percent(percentOf(part, whole), digits) : '—'

/** Same, with a plus sign on gains. */
export const changeOf = (part: number, whole: number, digits = 1): string =>
  whole > 0 ? signedPercent(percentOf(part, whole), digits) : '—'

/** Share of each gain that is withdrawn: one figure, or the range when levels differ. */
export function withdrawnText(levels: readonly LevelConfig[]): string {
  const shares = levels.map(withdrawalPct)
  const [low, high] = [Math.min(...shares), Math.max(...shares)]
  return low === high ? percent(low) : `${percent(low)} to ${percent(high)}`
}
