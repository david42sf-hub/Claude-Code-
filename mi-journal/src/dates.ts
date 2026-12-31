/** Un día se identifica por su fecha local, 'AAAA-MM-DD'. Nunca se pasa por UTC. */
export type DayKey = string
/**
 * Una hoja es de un día ('AAAA-MM-DD'), de un mes ('AAAA-MM') o de un año ('AAAA').
 * Ordenadas como texto, cada año va antes que sus meses y cada mes antes que sus días.
 */
export type SheetKey = string
export type SheetKind = 'dia' | 'mes' | 'anio'

export const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

const pad = (n: number, size = 2) => String(n).padStart(size, '0')
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const toKey = (d: Date): DayKey => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayKey = (): DayKey => toKey(new Date())

/** Mediodía: a esa hora ningún cambio de horario puede mover la fecha. */
function toDate(key: DayKey): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}

export function isDayKey(value: unknown): value is DayKey {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toKey(toDate(value)) === value
}

export const kindOf = (key: SheetKey): SheetKind => (key.length === 10 ? 'dia' : key.length === 7 ? 'mes' : 'anio')

export const firstDay = (key: SheetKey): DayKey => key + '-01-01'.slice(key.length - 4)

export function isSheetKey(value: unknown): value is SheetKey {
  return typeof value === 'string' && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(value) && isDayKey(firstDay(value))
}

/** La hoja del mismo tipo que está n puestos más allá. */
export function addSheets(key: SheetKey, n: number): SheetKey {
  const kind = kindOf(key)
  return kind === 'dia' ? addDays(key, n) : kind === 'mes' ? addMonths(key, n) : String(Number(key) + n).padStart(4, '0')
}

export function lastDay(key: SheetKey): DayKey {
  return kindOf(key) === 'dia' ? key : addDays(firstDay(addSheets(key, 1)), -1)
}

/** La hoja de otro tipo que corresponde a `key`: hacia dentro, la del primero de `near` que caiga en ella. */
export function sheetAs(kind: SheetKind, key: SheetKey, near: DayKey[]): SheetKey {
  const day = near.find((d) => d.startsWith(key)) ?? firstDay(key)
  return day.slice(0, { dia: 10, mes: 7, anio: 4 }[kind])
}

export function addDays(key: DayKey, n: number): DayKey {
  const d = toDate(key)
  d.setDate(d.getDate() + n)
  return toKey(d)
}

/** Mes como 'AAAA-MM'. */
export const monthOf = (key: DayKey) => key.slice(0, 7)

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  return monthOf(toKey(new Date(y, m - 1 + n, 1, 12)))
}

/** Las seis semanas (lunes a domingo) que cubren un mes. */
export function monthGrid(month: string): DayKey[] {
  const first = `${month}-01`
  return Array.from({ length: 42 }, (_, i) => addDays(first, i - weekdayIndex(first)))
}

export const daysOf = (month: string): DayKey[] => monthGrid(month).filter((d) => monthOf(d) === month)

/** 0 es lunes; 6, domingo. */
export const weekdayIndex = (key: DayKey) => (toDate(key).getDay() + 6) % 7

/** 'Lunes, 28 de diciembre de 2026', 'Diciembre de 2026' o 'Año 2026' */
export function longDate(key: SheetKey): string {
  if (kindOf(key) !== 'dia') return dayMonthYear(key)
  const d = toDate(key)
  return `${capitalize(WEEKDAYS[d.getDay()])}, ${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`
}

export const weekday = (key: DayKey) => capitalize(WEEKDAYS[toDate(key).getDay()])

/** Como longDate, pero sin el día de la semana: '28 de diciembre de 2026' */
export function dayMonthYear(key: SheetKey): string {
  if (kindOf(key) === 'mes') return monthName(key)
  if (kindOf(key) === 'anio') return `Año ${key}`
  const d = toDate(key)
  return `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`
}

export const countDays = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`
/** '12 días, 1 hoja de mes y 1 hoja de año' */
export function countSheets(keys: SheetKey[]): string {
  const n = { dia: 0, mes: 0, anio: 0 }
  for (const key of keys) n[kindOf(key)]++
  const pages = (count: number, of: string) => (count ? [`${count} ${count === 1 ? 'hoja' : 'hojas'} de ${of}`] : [])
  const parts = [...(n.dia || !keys.length ? [countDays(n.dia)] : []), ...pages(n.mes, 'mes'), ...pages(n.anio, 'año')]
  return parts.join(', ').replace(/, ([^,]*)$/, ' y $1')
}
export const countPhotos = (n: number) => `${n} ${n === 1 ? 'foto' : 'fotos'}`

/** 'Diciembre de 2026' */
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${capitalize(MONTHS[m - 1])} de ${y}`
}
