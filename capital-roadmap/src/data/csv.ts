import { isISODate } from '../domain/dates'
import { retainedProfit, type Ledger } from '../domain/ledger'
import { parseMoney } from '../domain/money'
import type { DailyRecord, ISODate } from '../domain/types'
import { recordProblem } from '../domain/validation'

const COLUMNS = [
  'date',
  'gross_pnl',
  'withdrawal',
  'reinvestment',
  'closing_balance',
  'level',
  'daily_target',
  'max_daily_loss',
  'note',
] as const

/** Quotes a cell and stops spreadsheets from running a note as a formula. */
function cell(value: string | number): string {
  let text = String(value)
  if (typeof value === 'string' && /^['=+\-@\t]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const uncell = (text: string) => (/^'['=+\-@\t]/.test(text) ? text.slice(1) : text)

export function exportCsv(ledger: Ledger): string {
  const rows = ledger.days.map((day) => [
    day.date,
    day.grossPnl,
    day.withdrawal,
    day.reinvestment,
    day.closing,
    `Level ${day.level.id}`,
    day.targets.grossProfit,
    -day.targets.maxLoss,
    day.record.note,
  ])
  return [COLUMNS, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

function splitCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '')
  const header = source.slice(0, source.search(/\r|\n|$/))
  const delimiter = [',', ';', '\t'].reduce((best, mark) =>
    header.split(mark).length > header.split(best).length ? mark : best,
  )
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  const endRow = () => {
    row.push(value)
    if (row.some((item) => item.trim())) rows.push(row)
    row = []
    value = ''
  }
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!
    if (quoted) {
      if (char !== '"') value += char
      else if (source[i + 1] === '"') value += source[++i]
      else quoted = false
    } else if (char === '"' && value === '') quoted = true
    else if (char === delimiter) {
      row.push(value)
      value = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++
      endRow()
    } else value += char
  }
  endRow()
  return rows
}

const ALIASES: Record<'date' | 'grossPnl' | 'withdrawal' | 'reinvestment' | 'note', string[]> = {
  date: ['date', 'trading_date', 'day'],
  grossPnl: ['gross_pnl', 'pnl', 'gross_profit', 'gross_profit_or_loss', 'result', 'profit'],
  withdrawal: ['withdrawal', 'withdrawals', 'actual_withdrawal', 'withdrawn'],
  reinvestment: ['reinvestment', 'actual_reinvestment', 'reinvested'],
  note: ['note', 'notes', 'comment'],
}

export type SlashDateOrder = 'mdy' | 'dmy'

export interface CsvImport {
  records: Omit<DailyRecord, 'id'>[]
  /** Rows that will not be imported, with the reason. */
  errors: { line: number; message: string }[]
  warnings: string[]
  /** True when dates look like 03/04/2026 and the reader must say which part is the month. */
  hasSlashDates: boolean
}

function parseDate(text: string, order: SlashDateOrder): ISODate | null {
  if (isISODate(text)) return text
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text)
  if (!match) return null
  const [month, day] = order === 'mdy' ? [match[1]!, match[2]!] : [match[2]!, match[1]!]
  const date = `${match[3]}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  return isISODate(date) ? date : null
}

export function parseCsv(text: string, today: ISODate, order: SlashDateOrder = 'mdy'): CsvImport {
  const result: CsvImport = { records: [], errors: [], warnings: [], hasSlashDates: false }
  const [header, ...rows] = splitCsv(text)
  if (!header) {
    result.errors.push({ line: 1, message: 'The file is empty.' })
    return result
  }
  const names = header.map((name) => name.trim().toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, ''))
  const column = (key: keyof typeof ALIASES) => names.findIndex((name) => ALIASES[key].includes(name))
  const at = {
    date: column('date'),
    grossPnl: column('grossPnl'),
    withdrawal: column('withdrawal'),
    reinvestment: column('reinvestment'),
    note: column('note'),
  }
  if (at.date < 0 || at.grossPnl < 0) {
    result.errors.push({ line: 1, message: 'Columns "date" and "gross_pnl" are required.' })
    return result
  }
  if (at.withdrawal < 0)
    result.warnings.push('There is no "withdrawal" column, so every withdrawal is set to $0.')

  let mismatched = 0
  const seen = new Set<ISODate>()
  rows.forEach((row, index) => {
    const line = index + 2
    const get = (position: number) => (position < 0 ? '' : (row[position] ?? '').trim())
    const fail = (message: string) => result.errors.push({ line, message })
    const rawDate = get(at.date)
    if (rawDate.includes('/')) result.hasSlashDates = true
    const date = parseDate(rawDate, order)
    if (!date) return fail(`"${rawDate}" is not a valid date. Use YYYY-MM-DD.`)
    if (date > today) return fail(`${date} is in the future.`)
    if (seen.has(date)) return fail(`${date} appears more than once in the file.`)
    const grossPnl = parseMoney(get(at.grossPnl))
    if (grossPnl === null) return fail(`"${get(at.grossPnl)}" is not a valid result.`)
    const withdrawal = get(at.withdrawal) === '' ? 0 : parseMoney(get(at.withdrawal))
    if (withdrawal === null) return fail(`"${get(at.withdrawal)}" is not a valid withdrawal.`)
    const record = { date, grossPnl, withdrawal, note: uncell(get(at.note)) }
    const problem = recordProblem(record)
    if (problem) return fail(problem)
    const reinvestment = parseMoney(get(at.reinvestment))
    if (reinvestment !== null && reinvestment !== retainedProfit(grossPnl, withdrawal)) mismatched++
    seen.add(date)
    result.records.push(record)
  })
  if (mismatched)
    result.warnings.push(
      `${mismatched} ${mismatched === 1 ? 'row has' : 'rows have'} a reinvestment that is not result − withdrawal. It is recalculated.`,
    )
  return result
}
