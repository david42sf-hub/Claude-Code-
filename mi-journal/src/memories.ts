import { addMonths, isSheetKey, kindOf, monthOf, type SheetKey } from './dates'
import { db, hasText, type Photo } from './db'

export interface Memory {
  date: SheetKey
  /** Años que han pasado; 0 es el mes anterior. */
  years: number
  text: string
  photo: Photo | undefined
}

/** El mismo día del mes anterior y de todos los años anteriores que tengan algo; de un mes o un año, solo los años. */
export async function memoriesOf(date: SheetKey): Promise<Memory[]> {
  const [year, rest] = [Number(date.slice(0, 4)), date.slice(4)]
  const firsts = [await db.entries.orderBy('date').first(), await db.photos.orderBy('date').first()]
  const from = Math.min(year, ...firsts.flatMap((f) => (f ? [Number(f.date.slice(0, 4))] : [])))
  const past = kindOf(date) === 'dia' ? [{ date: addMonths(monthOf(date), -1) + date.slice(7), years: 0 }] : []
  for (let y = year - 1; y >= from; y--) past.push({ date: String(y).padStart(4, '0') + rest, years: year - y })

  // El 31 no existe en todos los meses, ni el 29 de febrero en todos los años.
  const days = past.filter((p) => isSheetKey(p.date))
  const entries = await db.entries.bulkGet(days.map((p) => p.date))
  const photos = await db.photos.where('date').anyOf(days.map((p) => p.date)).sortBy('createdAt')
  return days
    .map((p, i) => ({ ...p, text: entries[i]?.text.trim() ?? '', photo: photos.find((f) => f.date === p.date) }))
    .filter((m) => hasText(m) || m.photo)
}

/** Vista desde hoy es «Hace un año»; desde otro día, «Un año antes». */
export function memoryLabel(years: number, isToday: boolean): string {
  const span = years === 0 ? 'un mes' : years === 1 ? 'un año' : `${years} años`
  return isToday ? `Hace ${span}` : `${span[0].toUpperCase()}${span.slice(1)} antes`
}
