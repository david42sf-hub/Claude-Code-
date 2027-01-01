import { isArea, isQuoted, stampOf } from './achievements'
import { fromBase64, toBase64 } from './bytes'
import { db, hasText, joinTexts, photosOf, type Day, type Entry, type Found, type Milestone, type Photo, type Reading } from './db'
import { fromJson, toJson } from './milestones'
import { isSheetKey, longDate, type DayKey, type SheetKey } from './dates'

/**
 * El mismo formato sirve para la copia de seguridad y para descargar en JSON; los dos se pueden restaurar.
 * Se arma día a día para no tener todas las fotos en memoria a la vez.
 */
export async function toBackup(days: Day[], milestones: Milestone[] = []): Promise<Blob> {
  const parts: BlobPart[] = [
    `{\n  "app": "mi-journal",\n  "version": 2,\n  "creada": ${JSON.stringify(new Date().toISOString())},\n  "dias": [\n`,
  ]
  for (const [i, d] of days.entries()) {
    const photos = d.photoCount ? await photosOf(d.date) : []
    const reading = await db.readings.get(d.date)
    const items = reading?.items?.filter((w) => isQuoted(d.text, w.quote))
    const hidden = reading?.hidden.filter((q) => isQuoted(d.text, q)) ?? []
    const day = {
      fecha: d.date,
      titulo: longDate(d.date),
      texto: d.text,
      ...(d.text && { creado: new Date(d.createdAt).toISOString(), modificado: new Date(d.updatedAt).toISOString() }),
      ...(photos.length && {
        fotos: photos.map((p) => ({
          id: p.id,
          ancho: p.width,
          alto: p.height,
          creada: new Date(p.createdAt).toISOString(),
          jpeg: toBase64(p.bytes),
        })),
      }),
      ...((items || hidden.length > 0) && {
        logros: {
          ...(items && { leidos: items.map((w) => ({ titulo: w.title, cita: w.quote, area: w.area })), huella: reading!.stamp }),
          quitados: hidden,
        },
      }),
    }
    parts.push(new Blob([JSON.stringify(day, null, 2).replace(/^/gm, '    '), i < days.length - 1 ? ',\n' : '\n']))
  }
  parts.push(milestones.length ? `  ],\n  "hitos": ${JSON.stringify(milestones.map(toJson), null, 2).replace(/\n/g, '\n  ')}\n}\n` : '  ]\n}\n')
  return new Blob(parts, { type: 'application/json' })
}

/** Un día que llega de fuera (copia de seguridad o CSV), aún sin guardar. */
export interface Incoming extends Entry {
  photos: Photo[]
  reading?: Reading
}

/** Los logros guardados en la copia; lo que no se entienda se ignora, porque se puede volver a leer. */
function parseReading(date: SheetKey, text: string, raw: unknown): Reading | undefined {
  const { leidos, huella, quitados } = (raw ?? {}) as Record<string, unknown>
  const hidden = Array.isArray(quitados) ? quitados.filter((q): q is string => typeof q === 'string' && isQuoted(text, q)) : []
  const read = Array.isArray(leidos) && huella === stampOf(text)
  if (!read && !hidden.length) return undefined
  if (!read) return { date, hidden }
  const items = leidos.flatMap((w): Found[] =>
    typeof w?.titulo === 'string' && typeof w.cita === 'string' && isQuoted(text, w.cita)
      ? [{ title: w.titulo, quote: w.cita, area: isArea(w.area) ? w.area : 'personal' }]
      : [],
  )
  return { date, hidden, items, stamp: huella as string }
}

export interface BackupFile {
  days: Incoming[]
  milestones: Milestone[]
  /** Elementos del archivo que no se entienden (fecha imposible, sin texto, foto dañada…). */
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
  const byDate = new Map<DayKey, Incoming>()
  const { milestones, unreadable: lost } = fromJson((data as { hitos?: unknown }).hitos)
  let unreadable = lost
  for (const item of list) {
    if (!item || !isSheetKey(item.fecha) || typeof item.texto !== 'string') {
      unreadable++
      continue
    }
    const photos: Photo[] = []
    for (const f of Array.isArray(item.fotos) ? item.fotos : []) {
      try {
        const bytes = fromBase64(f.jpeg)
        if (typeof f.id !== 'string' || !(f.ancho > 0 && f.alto > 0) || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw 0
        photos.push({ id: f.id, date: item.fecha, width: f.ancho, height: f.alto, bytes, createdAt: time(f.creada) })
      } catch {
        unreadable++
      }
    }
    const day: Incoming = {
      date: item.fecha,
      text: item.texto,
      createdAt: time(item.creado),
      updatedAt: time(item.modificado),
      photos,
      reading: parseReading(item.fecha, item.texto, item.logros),
    }
    if (!hasText(day) && photos.length === 0) continue
    const twin = byDate.get(day.date)
    byDate.set(
      day.date,
      twin ? { ...twin, text: joinTexts(twin.text, day.text), photos: [...twin.photos, ...photos] } : day,
    )
  }
  return { days: [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1)), milestones, unreadable }
}

export interface Conflict {
  date: DayKey
  current: string
  incoming: Incoming
}
/** Qué pasaría al traer unos días. Las fotos de cada uno son solo las que aún no están aquí. */
export interface RestorePlan {
  fresh: Incoming[]
  /** Días sin texto nuevo, pero con fotos que faltan. */
  photosOnly: Incoming[]
  same: number
  conflicts: Conflict[]
  /** Hitos que no están aquí. */
  milestones: Milestone[]
}
export type Choice = 'conservar' | 'reemplazar' | 'unir'

export async function planRestore(days: Incoming[], milestones: Milestone[] = []): Promise<RestorePlan> {
  const existing = await db.entries.bulkGet(days.map((d) => d.date))
  const have = new Set(await db.photos.where('id').anyOf(days.flatMap((d) => d.photos.map((p) => p.id))).primaryKeys())
  const plan: RestorePlan = { fresh: [], photosOnly: [], same: 0, conflicts: [], milestones: [] }
  const known = new Set(await db.milestones.where('id').anyOf(milestones.map((m) => m.id)).primaryKeys())
  plan.milestones = milestones.filter((m) => !known.has(m.id))
  days.forEach((day, i) => {
    const now = existing[i]
    const incoming = { ...day, photos: day.photos.filter((p) => !have.has(p.id)) }
    if (!hasText(incoming) || now?.text === incoming.text) {
      if (incoming.photos.length) plan.photosOnly.push(incoming)
      else plan.same++
    } else if (!hasText(now)) plan.fresh.push(incoming)
    else plan.conflicts.push({ date: incoming.date, current: now!.text, incoming })
  })
  return plan
}

export interface RestoreResult {
  added: number
  replaced: number
  joined: number
  kept: number
  photos: number
  milestones: number
  undo: () => Promise<void>
}

/**
 * Aplica el plan en una sola transacción: o entra todo o no cambia nada.
 * Solo se reemplaza un texto si sigue siendo el que se mostró al preguntar; si cambió
 * entretanto, se unen los dos. Las fotos que ya había nunca se quitan.
 */
export async function applyRestore(plan: RestorePlan, choices: Map<DayKey, Choice>): Promise<RestoreResult> {
  const missing = plan.conflicts.find((c) => !choices.has(c.date))
  if (missing) throw new Error(`Falta decidir qué hacer con ${longDate(missing.date)}.`)

  const result = { added: 0, replaced: 0, joined: 0, kept: 0, photos: 0, milestones: plan.milestones.length }
  const changes: { before: Entry | undefined; after: Entry }[] = []
  const newPhotos: string[] = []
  const readings: { date: SheetKey; before: Reading | undefined }[] = []

  await db.transaction('rw', db.entries, db.photos, db.readings, db.milestones, async () => {
    await db.milestones.bulkPut(plan.milestones)
    const keepReading = async (reading: Reading | undefined) => {
      if (!reading) return
      const before = await db.readings.get(reading.date)
      readings.push({ date: reading.date, before })
      await db.readings.put({ ...before, ...reading, hidden: [...new Set([...(before?.hidden ?? []), ...reading.hidden])] })
    }
    const write = async (before: Entry | undefined, { date, text, createdAt, updatedAt }: Entry) => {
      const after = { date, text, createdAt, updatedAt }
      await db.entries.put(after)
      changes.push({ before, after })
    }
    const addPhotos = async (photos: Photo[]) => {
      await db.photos.bulkPut(photos)
      newPhotos.push(...photos.map((p) => p.id))
      result.photos += photos.length
    }
    const join = (before: Entry, incoming: Entry): Entry => ({
      ...before,
      text: joinTexts(before.text, incoming.text),
      updatedAt: Date.now(),
    })
    for (const day of plan.photosOnly) await addPhotos(day.photos)
    for (const day of plan.fresh) {
      const now = await db.entries.get(day.date)
      if (hasText(now)) {
        await write(now, join(now!, day))
        result.joined++
      } else {
        await write(now, day)
        result.added++
      }
      await keepReading(day.reading)
      await addPhotos(day.photos)
    }
    for (const { date, current, incoming } of plan.conflicts) {
      const choice = choices.get(date)!
      if (choice === 'conservar') {
        result.kept++
        continue
      }
      const now = await db.entries.get(date)
      if (choice === 'reemplazar' && (!hasText(now) || now!.text === current)) {
        await write(now, { ...incoming, updatedAt: Date.now() })
        result.replaced++
      } else {
        await write(now, now ? join(now, incoming) : incoming)
        result.joined++
      }
      await keepReading(incoming.reading)
      await addPhotos(incoming.photos)
    }
  })

  const undo = () =>
    db.transaction('rw', db.entries, db.photos, db.readings, db.milestones, async () => {
      await db.milestones.bulkDelete(plan.milestones.map((m) => m.id))
      for (const { date, before } of readings) {
        if (before) await db.readings.put(before)
        else await db.readings.delete(date)
      }
      for (const { before, after } of changes) {
        const now = await db.entries.get(after.date)
        // Si después se siguió escribiendo en ese día, no se toca.
        if (now?.text !== after.text) continue
        if (before) await db.entries.put(before)
        else await db.entries.delete(after.date)
      }
      await db.photos.bulkDelete(newPhotos)
    })
  return { ...result, undo }
}
