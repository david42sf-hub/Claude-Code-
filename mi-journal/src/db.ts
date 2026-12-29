import Dexie, { type EntityTable } from 'dexie'
import type { DayKey } from './dates'

export interface Entry {
  date: DayKey
  text: string
  createdAt: number
  updatedAt: number
}

export const db = new Dexie('mi-journal') as Dexie & { entries: EntityTable<Entry, 'date'> }
db.version(1).stores({ entries: 'date' })

export const hasText = (e: { text: string } | undefined | null): boolean => !!e && e.text.trim() !== ''

/** Todos los días con texto, del más antiguo al más reciente. */
export async function allDays(): Promise<Entry[]> {
  return (await db.entries.orderBy('date').toArray()).filter(hasText)
}

export function saveDay(date: DayKey, text: string): Promise<void> {
  return db.transaction('rw', db.entries, async () => {
    if (text === '') {
      await db.entries.delete(date)
      return
    }
    const before = await db.entries.get(date)
    const now = Date.now()
    await db.entries.put({ date, text, createdAt: before?.createdAt ?? now, updatedAt: now })
  })
}

/** Borra un día y devuelve lo que había, para poder deshacerlo. */
export function deleteDay(date: DayKey): Promise<Entry | undefined> {
  return db.transaction('rw', db.entries, async () => {
    const before = await db.entries.get(date)
    await db.entries.delete(date)
    return before
  })
}

/** Devuelve un día borrado. Si entretanto se escribió algo nuevo ahí, conserva las dos cosas. */
export function undeleteDay(entry: Entry): Promise<void> {
  return db.transaction('rw', db.entries, async () => {
    const now = await db.entries.get(entry.date)
    await db.entries.put(
      hasText(now) ? { ...entry, text: joinTexts(entry.text, now!.text), updatedAt: Date.now() } : entry,
    )
  })
}

/** Une dos textos sin perder nada y sin repetir lo que uno ya incluye del otro. */
export function joinTexts(first: string, second: string): string {
  if (first.includes(second.trim())) return first
  if (second.includes(first.trim())) return second
  return `${first.trimEnd()}\n\n${second}`
}
