import Dexie, { type EntityTable } from 'dexie'
import { kindOf, type DayKey, type SheetKey } from './dates'

/** Lo escrito en una hoja: la de un día, la de un mes o la de un año. */
export interface Entry {
  date: SheetKey
  text: string
  createdAt: number
  updatedAt: number
}

/** Una foto de una hoja, siempre en JPEG. Se guarda en la misma base del dispositivo que los textos. */
export interface Photo {
  id: string
  date: SheetKey
  width: number
  height: number
  bytes: Uint8Array
  createdAt: number
}

/** Un logro encontrado en una hoja, con la frase exacta que lo cuenta. */
export interface Found {
  title: string
  quote: string
  area: 'trading' | 'deporte' | 'fe' | 'trabajo' | 'familia' | 'personal'
}

/** Lo que se sabe de los logros de una hoja, además de lo que la app lee sola. */
export interface Reading {
  date: SheetKey
  /** Frases que la persona ha quitado de su camino. */
  hidden: string[]
  /** Lo que encontró Claude, y la huella del texto que leyó. */
  items?: Found[]
  stamp?: string
}

/** Un momento importante traído de otra app, con su propio título. No forma parte del texto de ninguna hoja. */
export interface Milestone {
  id: string
  date: SheetKey
  title: string
  text: string
  kind: 'logro' | 'dinero' | 'fallo' | 'reto' | 'decision' | 'leccion' | 'personal' | 'hito'
  area: Found['area']
  /** De 1 a 10; 0 si no se indica. */
  importance: number
  /** De 0 a 3. */
  stars: number
  top: boolean
  tags: string[]
  hidden: boolean
  createdAt: number
}

/** Una hoja con contenido: texto, fotos o las dos cosas. */
export interface Day extends Entry {
  photoCount: number
}

export const db = new Dexie('mi-journal') as Dexie & {
  entries: EntityTable<Entry, 'date'>
  photos: EntityTable<Photo, 'id'>
  readings: EntityTable<Reading, 'date'>
  milestones: EntityTable<Milestone, 'id'>
}
db.version(1).stores({ entries: 'date' })
db.version(2).stores({ entries: 'date', photos: 'id, date' })
db.version(3).stores({ entries: 'date', photos: 'id, date', readings: 'date' })
db.version(4).stores({ entries: 'date', photos: 'id, date', readings: 'date', milestones: 'id, date' })

export const hasText = (e: { text: string } | undefined | null): boolean => !!e && e.text.trim() !== ''

/** Todas las hojas con texto o fotos, de la más antigua a la más reciente. */
export function allDays(): Promise<Day[]> {
  return db.transaction('r', db.entries, db.photos, async () => {
    const counts = new Map<DayKey, number>()
    for (const date of (await db.photos.orderBy('date').keys()) as DayKey[]) counts.set(date, (counts.get(date) ?? 0) + 1)
    const days: Day[] = []
    for (const entry of await db.entries.orderBy('date').toArray()) {
      const photoCount = counts.get(entry.date) ?? 0
      if (hasText(entry) || photoCount) days.push({ ...entry, photoCount })
      counts.delete(entry.date)
    }
    for (const [date, photoCount] of counts) days.push({ date, text: '', createdAt: 0, updatedAt: 0, photoCount })
    return days.sort((a, b) => (a.date < b.date ? -1 : 1))
  })
}

/** Entre dos fechas también caen, por orden, las hojas de los meses: aquí solo cuentan los días. */
const isDay = (key: SheetKey) => kindOf(key) === 'dia'

/** Qué días tienen texto y cuáles fotos, entre dos fechas (incluidas). */
export async function writtenDays(from: DayKey, to: DayKey): Promise<{ text: Set<DayKey>; photos: Set<DayKey> }> {
  const entries = await db.entries.where('date').between(from, to, true, true).toArray()
  const photos = (await db.photos.where('date').between(from, to, true, true).keys()) as DayKey[]
  return { text: new Set(entries.filter(hasText).map((d) => d.date).filter(isDay)), photos: new Set(photos.filter(isDay)) }
}

/** Cuáles de estas hojas tienen texto o fotos. */
export async function filled(keys: SheetKey[]): Promise<Set<SheetKey>> {
  const entries = await db.entries.bulkGet(keys)
  const photos = (await db.photos.where('date').anyOf(keys).keys()) as SheetKey[]
  return new Set([...keys.filter((_, i) => hasText(entries[i])), ...photos])
}

export const photosOf = (date: DayKey): Promise<Photo[]> => db.photos.where('date').equals(date).sortBy('createdAt')

export function saveDay(date: DayKey, text: string): Promise<void> {
  return db.transaction('rw', db.entries, db.readings, async () => {
    if (text === '') {
      await db.entries.delete(date)
      await db.readings.delete(date)
      return
    }
    const before = await db.entries.get(date)
    const now = Date.now()
    await db.entries.put({ date, text, createdAt: before?.createdAt ?? now, updatedAt: now })
  })
}

export interface RemovedDay {
  entry: Entry | undefined
  photos: Photo[]
  reading?: Reading
}

/** Borra un día con sus fotos y devuelve lo que había, para poder deshacerlo. */
export function deleteDay(date: DayKey): Promise<RemovedDay> {
  return db.transaction('rw', db.entries, db.photos, db.readings, async () => {
    const removed = { entry: await db.entries.get(date), photos: await photosOf(date), reading: await db.readings.get(date) }
    await db.entries.delete(date)
    await db.readings.delete(date)
    await db.photos.bulkDelete(removed.photos.map((p) => p.id))
    return removed
  })
}

/** Devuelve un día borrado. Si entretanto se escribió algo nuevo ahí, conserva las dos cosas. */
export function undeleteDay({ entry, photos, reading }: RemovedDay): Promise<void> {
  return db.transaction('rw', db.entries, db.photos, db.readings, async () => {
    if (entry) {
      const now = await db.entries.get(entry.date)
      await db.entries.put(
        hasText(now) ? { ...entry, text: joinTexts(entry.text, now!.text), updatedAt: Date.now() } : entry,
      )
    }
    await db.photos.bulkPut(photos)
    if (reading) await db.readings.put(reading)
  })
}

/** Une dos textos sin perder nada y sin repetir lo que uno ya incluye del otro. */
export function joinTexts(first: string, second: string): string {
  if (first.includes(second.trim())) return first
  if (second.includes(first.trim())) return second
  return `${first.trimEnd()}\n\n${second}`
}
