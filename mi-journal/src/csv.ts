import type { Incoming } from './backup'
import { isDayKey, kindOf, MONTHS, toKey, type SheetKey, type SheetKind } from './dates'

/** Lee un CSV de cualquier app: UTF-8, UTF-16 o el Windows-1252 de los Excel antiguos. */
export function decode(buffer: ArrayBuffer): string {
  const b = new Uint8Array(buffer)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b)
  } catch {
    return new TextDecoder('windows-1252').decode(b)
  }
}

function split(raw: string, sep: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (raw[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (c === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (c === sep) {
      row.push(cell)
      cell = ''
    } else if (c === '\n') {
      rows.push([...row, cell])
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) rows.push([...row, cell])
  return rows.filter((r) => r.some((v) => v.trim() !== ''))
}

export interface Table {
  headers: string[]
  rows: string[][]
}

export function parseCsv(text: string): Table {
  let raw = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const hint = /^sep=(.)\n/i.exec(raw)
  if (hint) raw = raw.slice(hint[0].length)
  // El separador bueno es el que reparte más filas en el mismo número de columnas (y más de una).
  let best: string[][] = []
  let score = 0
  for (const sep of hint ? [hint[1]] : [',', ';', '\t', '|']) {
    const rows = split(raw, sep)
    const width = rows[0]?.length ?? 0
    const s = width > 1 ? rows.filter((r) => r.length === width).length / rows.length + width / 1000 : 0
    if (s > score) [best, score] = [rows, s]
  }
  if (best.length < 2) throw new Error('No encuentro una tabla en este archivo. Tiene que ser un CSV con una fila de títulos y al menos dos columnas.')
  const [headers, ...rows] = best
  return { headers: headers.map((h, i) => h.trim() || `Columna ${i + 1}`), rows }
}

// ---------- fechas ----------

export type DateOrder = 'dma' | 'mda'
export interface Moment {
  date: SheetKey
  /** Minutos desde medianoche, si la celda trae hora. */
  time: number | null
}

export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const ENGLISH = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const monthNumber = (word: string) => {
  if (word.length < 3) return 0
  if (word === 'sept' || word === 'setiembre') return 9
  return Math.max(MONTHS.findIndex((m) => m.startsWith(word)), ENGLISH.findIndex((m) => m.startsWith(word))) + 1
}

export function parseTime(cell: string): number | null {
  const m = /(?:^|[\sT,])(\d{1,2}):(\d{2})(?::\d{2}(?:[.,]\d+)?)?\s*([ap])?\.?\s?m?\b/i.exec(cell)
  if (!m) return null
  let h = Number(m[1])
  const half = m[3]?.toLowerCase()
  if (half) h = (h % 12) + (half === 'p' ? 12 : 0)
  return h < 24 && Number(m[2]) < 60 ? h * 60 + Number(m[2]) : null
}

const YEAR = /^(19|20)\d{2}$/

const KIND: Record<string, SheetKind> = {
  dia: 'dia', diario: 'dia', diaria: 'dia', day: 'dia', daily: 'dia',
  // No hay hoja de semana: lo semanal se queda en su fecha.
  semana: 'dia', semanal: 'dia', week: 'dia', weekly: 'dia',
  mes: 'mes', mensual: 'mes', month: 'mes', monthly: 'mes',
  ano: 'anio', anio: 'anio', anual: 'anio', year: 'anio', yearly: 'anio', annual: 'anio',
}
const FILLER = /^(resumen|revision|reflexion|repaso|cierre|balance|reporte|informe|notas?|hoja|review|summary|recap|report|reflection|notes?|journal|de|del|el|la|of|the|for)$/
const tokens = (cell: string) => plain(cell).split(/[\s,.:;|_/'’()–—-]+/).filter(Boolean)

/** 'Mensual', 'Resumen del mes', 'Yearly review': de qué tipo de hoja habla, si no dice nada más. */
export function kindWord(cell: string): SheetKind | null {
  const words = tokens(cell).filter((t) => !FILLER.test(t))
  if (!words.length || !words.every((w) => Object.hasOwn(KIND, w))) return null
  // En 'Diario mensual', diario es el cuaderno.
  const kinds = new Set(words.map((w) => KIND[w]))
  if (kinds.size > 1) kinds.delete('dia')
  return kinds.size === 1 ? [...kinds][0] : null
}

/** Un mes o un año enteros: '2026-12', '12/2026', 'Diciembre de 2026', 'dic-26', 'Año 2026', '2026'. */
export function parsePeriod(cell: string): SheetKey | null {
  const all = tokens(cell)
  const kinds = new Set(all.filter((t) => Object.hasOwn(KIND, t)).map((t) => KIND[t]))
  const rest = all.filter((t) => !FILLER.test(t) && !Object.hasOwn(KIND, t))
  if (rest.length === 1) return YEAR.test(rest[0]) && !kinds.has('mes') ? rest[0] : null
  if (rest.length !== 2) return null
  const s = plain(cell)
  const short = /^[a-z]{3,}\.?\s*[-'’]\s*\d{2}$/.test(s)
  const year = rest.find((t) => YEAR.test(t)) ?? (short ? `20${rest[1]}` : null)
  if (!year) return null
  const other = rest[0] === year ? rest[1] : rest[0]
  // Con punto sería un precio (1.1985), no un mes.
  const numeric = /^\d{1,2}$/.test(other) && (kinds.has('mes') || /(^|\s)(\d{1,2}\s?[/-]\s?\d{4}|\d{4}\s?[/-]\s?\d{1,2})$/.test(s))
  const month = numeric ? Number(other) : monthNumber(other)
  return month >= 1 && month <= 12 ? `${year}-${String(month).padStart(2, '0')}` : null
}

const NUMERIC = /^(?:[a-z]+\.?,?\s+)?(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/

export function parseMoment(cell: string, order: DateOrder): Moment | null {
  const s = plain(cell)
  const build = (y: number, m: number, d: number): Moment | null => {
    const date = `${String(y < 100 ? 2000 + y : y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    return isDayKey(date) ? { date, time: parseTime(cell) } : null
  }
  // Un instante con zona horaria (…Z, …+02:00) o en segundos: cuenta el día que era aquí.
  if (/^\d{4}-\d{2}-\d{2}[t ]\d{2}:\d{2}.*(z|[+-]\d{2}:?\d{2})$/.test(s) || /^\d{10}(\d{3})?$/.test(s)) {
    const d = /^\d+$/.test(s) ? new Date(Number(s) * (s.length === 10 ? 1000 : 1)) : new Date(cell.trim().replace(' ', 'T'))
    return Number.isNaN(d.getTime()) ? null : { date: toKey(d), time: d.getHours() * 60 + d.getMinutes() }
  }
  const period = parsePeriod(cell)
  if (period) return { date: period, time: null }
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s) ?? /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(s)
  if (m) return build(+m[1], +m[2], +m[3])
  m = NUMERIC.exec(s)
  if (m) return order === 'dma' ? build(+m[3], +m[2], +m[1]) : build(+m[3], +m[1], +m[2])
  // '28 de diciembre de 2026', 'lunes, 28 dic 2026'
  m = /(?:^|\s)(\d{1,2})(?:º|°|st|nd|rd|th)?[\s-]+(?:de\s+)?([a-z]{3,})\.?,?[\s-]+(?:de\s+|del\s+)?(\d{4})\b/.exec(s)
  if (m && monthNumber(m[2])) return build(+m[3], monthNumber(m[2]), +m[1])
  // 'Monday, December 28, 2026', 'dic 28, 2026'
  m = /(?:^|\s)([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/.exec(s)
  if (m && monthNumber(m[1])) return build(+m[3], monthNumber(m[1]), +m[2])
  return null
}

/** Con 03/04/2026 no se sabe si es 3 de abril o 4 de marzo: null si ninguna fila lo aclara. */
export function detectOrder(cells: string[]): DateOrder | null {
  let numeric = false
  for (const c of cells) {
    const m = NUMERIC.exec(plain(c))
    if (!m) continue
    numeric = true
    if (+m[1] > 12) return 'dma'
    if (+m[2] > 12) return 'mda'
  }
  return numeric ? null : 'dma'
}

// ---------- columnas ----------

const TEXT = /^(texto?|notas?|notes?|note[ _]text|entrada|entry|entries|content|contenido|body|cuerpo|journal|diary|diario|descripcion|description|comments?|comentarios?|message|mensaje)$/
const TITLE = /^(titulo|title|note[ _]title|asunto|subject)$/
const TIME = /^(time|hora)$/

const KIND_NAME = /^(tipo|type|periodo|period|periodicidad|frecuencia|frequency|hoja|vista|view|categoria|category|plantilla|template)\b/

/** El año, el mes y el día en columnas sueltas; -1 la que falte. */
export interface Parts {
  year: number
  month: number
  day: number
}

export interface Guess {
  /** -1 si no hay una columna con la fecha entera. */
  date: number
  text: number[]
  /** Columna que dice 'diario', 'mensual' o 'anual'. */
  kind?: number
  parts?: Parts | null
}

function datePart({ year, month, day }: Parts, row: string[]): SheetKey | null {
  const cell = (i: number) => (i < 0 ? '' : plain(row[i] ?? '').replace(/^(\d+)[.,]0+$/, '$1'))
  const [y, m, d] = [cell(year), cell(month), cell(day)]
  if (!YEAR.test(y)) return null
  if (!m) return d ? null : y
  const n = /^\d{1,2}$/.test(m) ? Number(m) : monthNumber(m.replace(/\.$/, ''))
  if (n < 1 || n > 12) return null
  const key = `${y}-${String(n).padStart(2, '0')}`
  if (!d) return key
  const whole = `${key}-${d.padStart(2, '0')}`
  return isDayKey(whole) ? whole : null
}

export function guessColumns({ headers, rows }: Table): Guess {
  const sample = rows.slice(0, 200)
  const dated = headers.map((h, i) => {
    // Una columna suelta con el año no es la fecha, salvo que se llame así.
    const isDate = /fecha|date|period/.test(plain(h))
    const cells = sample.map((r) => r[i] ?? '').filter((c) => c.trim() && (isDate || !YEAR.test(c.trim())))
    return cells.length ? cells.filter((c) => parseMoment(c, 'dma') ?? parseMoment(c, 'mda')).length / cells.length : 0
  })
  const best = Math.max(...dated)
  const names = headers.map(plain)
  const candidates = headers.map((_, i) => i).filter((i) => dated[i] >= 0.5 && dated[i] >= best - 0.05)
  const date = candidates.find((i) => /fecha|date|dia|day/.test(names[i])) ?? candidates[0] ?? -1

  const filled = (i: number) => sample.map((r) => r[i] ?? '').filter((c) => c.trim())
  const find = (name: RegExp) => headers.findIndex((_, i) => name.test(names[i]) && filled(i).length > 0)
  const year = find(/^(ano|anio|year)$/)
  const day = find(/^(dia|day)( (del mes|of month))?$/)
  const numbered = day >= 0 && filled(day).every((c) => /^\s*\d{1,2}(\.0+)?\s*$/.test(c))
  const parts = year >= 0 ? { year, month: find(/^(mes|month)$/), day: numbered ? day : -1 } : null
  const kind = headers.findIndex((_, i) => {
    if (i === date || i === parts?.year || i === parts?.month || i === parts?.day) return false
    const words = filled(i).map(kindWord)
    return KIND_NAME.test(names[i]) ? words.some(Boolean) : words.length > 0 && words.every(Boolean) && !TEXT.test(names[i]) && !TITLE.test(names[i])
  })

  const placing = [date, kind, ...(parts ? Object.values(parts) : [])]
  const usable = headers.map((_, i) => i).filter((i) => !placing.includes(i) && dated[i] < 0.5 && sample.some((r) => r[i]?.trim()))
  let text = usable.filter((i) => TEXT.test(names[i]) || TITLE.test(names[i]))
  if (!text.some((i) => TEXT.test(names[i]))) {
    // Ningún nombre conocido: la columna con más letra suele ser la nota.
    const size = (i: number) => sample.reduce((n, r) => n + (r[i]?.length ?? 0), 0)
    const longest = usable.filter((i) => !text.includes(i)).sort((a, b) => size(b) - size(a))[0]
    if (longest !== undefined) text = [...text, longest].sort((a, b) => a - b)
  }
  return { date, text, kind, parts }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' }
/** Algunas apps (Daylio, por ejemplo) exportan las notas con etiquetas HTML. */
function clean(cell: string): string {
  if (!/<(br|p|div)\b[^>]*>/i.test(cell)) return cell.trim()
  return cell
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(#39|[a-z]+);/g, (all, name) => ENTITIES[name] ?? all)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export interface CsvDays {
  days: Incoming[]
  /** Filas con texto cuya fecha no se entiende. */
  undated: number
  /** Filas sin nada en las columnas elegidas. */
  empty: number
  /** Filas con un día concreto que van a la hoja del mes o del año, porque su tipo o su título lo dicen. */
  raised: number
}

const LENGTH = { dia: 10, mes: 7, anio: 4 }

/**
 * Reúne las filas por hoja (día, mes o año), en orden de fecha y de hora si la hay. Nada se guarda todavía.
 * Con `raise` en false, el tipo y el título no cuentan: cada fila se queda en la fecha que trae.
 */
export function daysFromCsv({ headers, rows }: Table, columns: Guess, order: DateOrder, raise = true): CsvDays {
  const timeColumn = headers.findIndex((h, i) => TIME.test(plain(h)) && !columns.text.includes(i))
  const titleColumn = headers.findIndex((h, i) => TITLE.test(plain(h)) && i !== columns.date)
  const named = headers.map((h, i) => (TEXT.test(plain(h)) || TITLE.test(plain(h)) || columns.text.length === 1 || !columns.text.includes(i) ? '' : `${h}: `))
  const sheets = new Map<SheetKey, { from: SheetKey; time: number | null; text: string }[]>()
  let undated = 0
  let empty = 0
  let raised = 0

  const place = (row: string[]): (Moment & { from: SheetKey }) | null => {
    const cell = (i: number | undefined) => (i === undefined || i < 0 ? '' : (row[i] ?? '').trim())
    const dated = cell(columns.date)
    const split = dated || !columns.parts ? null : datePart(columns.parts, row)
    const when = dated ? parseMoment(dated, order) : split ? { date: split, time: null } : null
    const title = cell(titleColumn)
    const period = YEAR.test(title) ? null : parsePeriod(title)
    if (!when) return !dated && period ? { date: period, time: null, from: period } : null
    if (!raise) return { ...when, from: when.date }
    // El tipo manda sobre el título; y un título como 'Diciembre de 2026', sobre el día en que se escribió.
    const kind = kindWord(cell(columns.kind))
    if (!kind && period) return { ...when, date: period, from: when.date }
    return { ...when, date: when.date.slice(0, LENGTH[kind ?? kindWord(title) ?? 'dia']), from: when.date }
  }

  for (const row of rows) {
    const text = columns.text
      .map((i) => ({ i, value: clean(row[i] ?? '') }))
      .filter((c) => c.value)
      .map((c) => named[c.i] + c.value)
      .join('\n')
    if (!text) {
      empty++
      continue
    }
    const when = place(row)
    if (!when) {
      undated++
      continue
    }
    if (kindOf(when.from) === 'dia' && kindOf(when.date) !== 'dia') raised++
    const time = when.time ?? (timeColumn >= 0 ? parseTime(row[timeColumn] ?? '') : null)
    sheets.set(when.date, [...(sheets.get(when.date) ?? []), { from: when.from, time, text }])
  }
  const now = Date.now()
  const days = [...sheets].map(([date, notes]): Incoming => {
    const timed = notes.every((n) => n.time !== null)
    notes.sort((a, b) => (a.from === b.from ? (timed ? a.time! - b.time! : 0) : a.from < b.from ? -1 : 1))
    return { date, text: notes.map((n) => n.text).join('\n\n'), createdAt: now, updatedAt: now, photos: [] }
  })
  return { days: days.sort((a, b) => (a.date < b.date ? -1 : 1)), undated, empty, raised }
}
