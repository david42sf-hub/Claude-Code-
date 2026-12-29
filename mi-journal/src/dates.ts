/** Un día se identifica por su fecha local, 'AAAA-MM-DD'. Nunca se pasa por UTC. */
export type DayKey = string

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

/** 'Lunes, 28 de diciembre de 2026' */
export function longDate(key: DayKey): string {
  const d = toDate(key)
  return `${capitalize(WEEKDAYS[d.getDay()])}, ${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`
}

export const weekday = (key: DayKey) => capitalize(WEEKDAYS[toDate(key).getDay()])

/** '28 de diciembre de 2026' */
export function dayMonthYear(key: DayKey): string {
  const d = toDate(key)
  return `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`
}

export const countDays = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`
export const countPhotos = (n: number) => `${n} ${n === 1 ? 'foto' : 'fotos'}`

/** 'Diciembre de 2026' */
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${capitalize(MONTHS[m - 1])} de ${y}`
}
