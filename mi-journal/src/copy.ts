import { toBackup } from './backup'
import { allDays, db, hasText } from './db'
import { countDays, todayKey, toKey, type DayKey } from './dates'
import { saveFile } from './save'

const LAST = 'mi-journal:ultima-copia'
const LATER = 'mi-journal:copia-luego'
const DAY = 86_400_000
/** Cada cuánto se recuerda la copia, y cuánto calla el aviso al cerrarlo. */
const DUE = 14
const QUIET = 7

/** Momento de la última copia. Las primeras versiones guardaban solo el día. */
export function lastCopy(): number | null {
  const saved = localStorage.getItem(LAST)
  if (!saved) return null
  return Number(saved) || Date.parse(`${saved}T00:00:00`) || null
}

export const lastCopyDay = (): DayKey | null => {
  const last = lastCopy()
  return last === null ? null : toKey(new Date(last))
}

/** Descarga la copia con todo y devuelve el nombre del archivo. */
export async function makeCopy(): Promise<string> {
  const name = `journal_copia_${todayKey()}.json`
  // Se anota el momento de empezar: lo que se escriba mientras tanto aún no tiene copia.
  const started = Date.now()
  await saveFile(await toBackup(await allDays(), await db.milestones.toArray()), name)
  localStorage.setItem(LAST, String(started))
  return name
}

export const remindLater = () => localStorage.setItem(LATER, String(Date.now() + QUIET * DAY))

export function ago(days: number): string {
  if (days < 14) return `hace ${countDays(days)}`
  if (days < 60) return `hace ${Math.floor(days / 7)} semanas`
  if (days < 365) return `hace ${Math.floor(days / 30.4)} meses`
  const years = Math.floor(days / 365)
  return years === 1 ? 'hace más de un año' : `hace más de ${years} años`
}

/** El aviso que toca enseñar ahora, o null si la copia está al día o no hay nada nuevo que copiar. */
export async function copyReminder(now = Date.now()): Promise<string | null> {
  const last = lastCopy()
  if (Number(localStorage.getItem(LATER)) > now) return null
  if (last && now - last < DUE * DAY) return null
  if (last) {
    const isNew = (await db.entries.filter((e) => hasText(e) && e.updatedAt > last).first()) ?? (await db.photos.filter((p) => p.createdAt > last).first()) ?? (await db.milestones.filter((m) => m.createdAt > last).first())
    return isNew ? `Tu última copia es de ${ago(Math.floor((now - last) / DAY))}.` : null
  }
  const written = await db.entries.filter(hasText).primaryKeys()
  const days = new Set([...written, ...(await db.photos.orderBy('date').uniqueKeys())])
  return days.size + (await db.milestones.count()) >= 3 ? 'Aún no tienes ninguna copia de tu journal.' : null
}
