import { db, hasText, joinTexts, type Entry } from './db'
import { isDayKey, longDate, type DayKey } from './dates'

/** El mismo formato sirve para la copia de seguridad y para descargar en JSON; los dos se pueden restaurar. */
export function toBackup(days: Entry[]): string {
  return JSON.stringify(
    {
      app: 'mi-journal',
      version: 1,
      creada: new Date().toISOString(),
      dias: days.map((d) => ({
        fecha: d.date,
        titulo: longDate(d.date),
        texto: d.text,
        creado: new Date(d.createdAt).toISOString(),
        modificado: new Date(d.updatedAt).toISOString(),
      })),
    },
    null,
    2,
  )
}

export interface BackupFile {
  days: Entry[]
  /** Elementos del archivo que no se entienden (fecha imposible, sin texto…). */
  unreadable: number
}

export function parseBackup(raw: string): BackupFile {
  let data: unknown
  try {
    data = JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('El archivo no es un JSON válido. Puede estar incompleto o no ser una copia de Mi journal.')
  }
  const list = (data as { dias?: unknown } | null)?.dias
  if (!Array.isArray(list)) throw new Error('Este archivo no es una copia de Mi journal: no contiene la lista de días.')

  const now = Date.now()
  const time = (v: unknown) => (typeof v === 'string' && Date.parse(v)) || now
  const byDate = new Map<DayKey, Entry>()
  let unreadable = 0
  for (const item of list) {
    if (!item || !isDayKey(item.fecha) || typeof item.texto !== 'string') {
      unreadable++
      continue
    }
    const day: Entry = {
      date: item.fecha,
      text: item.texto,
      createdAt: time(item.creado),
      updatedAt: time(item.modificado),
    }
    if (!hasText(day)) continue
    const twin = byDate.get(day.date)
    byDate.set(day.date, twin ? { ...twin, text: joinTexts(twin.text, day.text) } : day)
  }
  return { days: [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1)), unreadable }
}

export interface Conflict {
  date: DayKey
  current: string
  incoming: Entry
}
export interface RestorePlan {
  fresh: Entry[]
  same: number
  conflicts: Conflict[]
}
export type Choice = 'conservar' | 'reemplazar' | 'unir'

export async function planRestore(days: Entry[]): Promise<RestorePlan> {
  const existing = await db.entries.bulkGet(days.map((d) => d.date))
  const plan: RestorePlan = { fresh: [], same: 0, conflicts: [] }
  days.forEach((incoming, i) => {
    const now = existing[i]
    if (!hasText(now)) plan.fresh.push(incoming)
    else if (now!.text === incoming.text) plan.same++
    else plan.conflicts.push({ date: incoming.date, current: now!.text, incoming })
  })
  return plan
}

export interface RestoreResult {
  added: number
  replaced: number
  joined: number
  kept: number
  undo: () => Promise<void>
}

/**
 * Aplica la restauración en una sola transacción: o entra todo o no cambia nada.
 * Solo se reemplaza un día si sigue teniendo el texto que se mostró al preguntar;
 * si cambió entretanto, se unen los dos.
 */
export async function applyRestore(plan: RestorePlan, choices: Map<DayKey, Choice>): Promise<RestoreResult> {
  const missing = plan.conflicts.find((c) => !choices.has(c.date))
  if (missing) throw new Error(`Falta decidir qué hacer con el ${longDate(missing.date)}.`)

  const result = { added: 0, replaced: 0, joined: 0, kept: 0 }
  const changes: { before: Entry | undefined; after: Entry }[] = []

  await db.transaction('rw', db.entries, async () => {
    const write = async (before: Entry | undefined, after: Entry) => {
      await db.entries.put(after)
      changes.push({ before, after })
    }
    const join = (before: Entry, incoming: Entry): Entry => ({
      ...before,
      text: joinTexts(before.text, incoming.text),
      updatedAt: Date.now(),
    })
    for (const day of plan.fresh) {
      const now = await db.entries.get(day.date)
      if (hasText(now)) {
        await write(now, join(now!, day))
        result.joined++
      } else {
        await write(now, day)
        result.added++
      }
    }
    for (const { date, current, incoming } of plan.conflicts) {
      const choice = choices.get(date)!
      const now = await db.entries.get(date)
      if (choice === 'conservar') result.kept++
      else if (choice === 'reemplazar' && (!hasText(now) || now!.text === current)) {
        await write(now, { ...incoming, updatedAt: Date.now() })
        result.replaced++
      } else {
        await write(now, now ? join(now, incoming) : incoming)
        result.joined++
      }
    }
  })

  const undo = () =>
    db.transaction('rw', db.entries, async () => {
      for (const { before, after } of changes) {
        const now = await db.entries.get(after.date)
        // Si después de restaurar se siguió escribiendo en ese día, no se toca.
        if (now?.text !== after.text) continue
        if (before) await db.entries.put(before)
        else await db.entries.delete(after.date)
      }
    })
  return { ...result, undo }
}
