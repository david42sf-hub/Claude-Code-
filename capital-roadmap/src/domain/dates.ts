import type { ISODate } from './types'

const DAY_MS = 86_400_000

function toUtc(date: ISODate): Date {
  return new Date(`${date}T00:00:00Z`)
}

function fromUtc(date: Date): ISODate {
  return date.toISOString().slice(0, 10)
}

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = toUtc(value)
  return !Number.isNaN(parsed.getTime()) && fromUtc(parsed) === value
}

/** Today on the trader's own calendar (not UTC). */
export function today(now: Date = new Date()): ISODate {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${String(now.getDate()).padStart(2, '0')}`
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUtc(new Date(toUtc(date).getTime() + days * DAY_MS))
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / DAY_MS)
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(date: ISODate): number {
  return toUtc(date).getUTCDay()
}

/** Weeks run Monday to Sunday. */
export function startOfWeek(date: ISODate): ISODate {
  return addDays(date, -((weekday(date) + 6) % 7))
}

export function endOfWeek(date: ISODate): ISODate {
  return addDays(startOfWeek(date), 6)
}

export function startOfMonth(date: ISODate): ISODate {
  return `${date.slice(0, 7)}-01`
}

export function endOfMonth(date: ISODate): ISODate {
  const [year, month] = date.split('-').map(Number) as [number, number]
  return fromUtc(new Date(Date.UTC(year, month, 0)))
}

export function startOfYear(date: ISODate): ISODate {
  return `${date.slice(0, 4)}-01-01`
}

export function endOfYear(date: ISODate): ISODate {
  return `${date.slice(0, 4)}-12-31`
}

export function formatDate(date: ISODate, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(toUtc(date))
}

export const shortDate = (date: ISODate) => formatDate(date, { month: 'short', day: 'numeric' })
export const longDate = (date: ISODate) =>
  formatDate(date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
export const mediumDate = (date: ISODate) =>
  formatDate(date, { month: 'short', day: 'numeric', year: 'numeric' })
export const monthName = (date: ISODate) => formatDate(date, { month: 'long', year: 'numeric' })
