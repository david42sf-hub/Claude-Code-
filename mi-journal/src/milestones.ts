import { AREAS, areaOf, isArea, type Area } from './achievements'
import { detectOrder, guessColumns, parseMoment, plain, type Table } from './csv'
import { db, type Milestone } from './db'
import { isSheetKey } from './dates'

export const KINDS = {
  logro: 'Logro',
  dinero: 'Hito económico',
  fallo: 'Fallo',
  reto: 'Reto',
  decision: 'Decisión',
  leccion: 'Lección',
  personal: 'Crecimiento personal',
  hito: 'Otro hito',
} as const
export type Kind = keyof typeof KINDS
const isKind = (v: unknown): v is Kind => typeof v === 'string' && Object.hasOwn(KINDS, v)

export const countMilestones = (n: number) => `${n} ${n === 1 ? 'hito' : 'hitos'}`

const KIND_WORDS: [Kind, RegExp][] = [
  ['dinero', /financ|econom|dinero|money|payout|pago|retiro/],
  ['fallo', /fail|fallo|fracaso|error|mistake|perdida|loss/],
  ['reto', /challenge|reto|desafio/],
  ['decision', /decision/],
  ['leccion', /lesson|leccion|aprendi|learn/],
  ['personal', /personal|growth|crecimiento|desarrollo/],
  ['logro', /achiev|logro|award|win|exito/],
]
const kindOfCell = (cell: string): Kind => {
  const name = plain(cell)
  return isKind(name) ? name : (KIND_WORDS.find(([, r]) => r.test(name))?.[0] ?? 'hito')
}

const COLUMNS = {
  title: /^(titulo|title|nombre|name|hito|milestone|logro|achievement|event|evento)$/,
  text: /^(texto|text|descripcion|description|detalles?|details?|notas?|notes?|contenido|content)$/,
  kind: /^(tipo|type|categoria|category|kind)$/,
  importance: /^(importancia|importance|impacto|impact|prioridad|priority|peso|weight|score|puntuacion)$/,
  stars: /^(estrellas?|stars?)$/,
  top: /^(top|destacad[oa]|featured|pinned|fijad[oa]|favorit[oa]|favou?rite)$/,
  tags: /^(etiquetas?|tags?)$/,
  area: /^(area|ambito|tema)$/,
}

const limit = (v: number, max: number) => (Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0)
const number = (cell: string, max: number) => limit(Number(/\d+([.,]\d+)?/.exec(cell)?.[0].replace(',', '.') ?? 0), max)
const starsIn = (cell: string) => (/[★⭐]/u.test(cell) ? Math.min(3, cell.match(/[★⭐]/gu)!.length) : number(cell, 3))
const yes = (cell: string) => /^(si|yes|true|1|x|top)$/.test(plain(cell))

export interface MilestoneFile {
  milestones: Milestone[]
  unreadable: number
}

/** Un CSV es de hitos si, además de fecha y título, dice su importancia, sus estrellas o cuáles destacan. */
export function milestonesFromCsv(table: Table): MilestoneFile | null {
  const names = table.headers.map(plain)
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, r]) => [k, names.findIndex((n) => r.test(n))])) as Record<keyof typeof COLUMNS, number>
  const named = names.findIndex((n) => /^(fecha|date)$/.test(n))
  const date = named >= 0 ? named : guessColumns(table).date
  if (date < 0 || at.title < 0 || (at.importance < 0 && at.stars < 0 && at.top < 0)) return null
  const order = detectOrder(table.rows.map((r) => r[date] ?? ''))
  if (!order) return null

  const now = Date.now()
  const seen = new Map<string, number>()
  const milestones: Milestone[] = []
  let unreadable = 0
  table.rows.forEach((row, i) => {
    const cell = (k: keyof typeof COLUMNS) => (at[k] < 0 ? '' : (row[at[k]] ?? '').trim())
    const when = parseMoment(row[date] ?? '', order)
    const title = cell('title')
    if (!when || !title) {
      unreadable++
      return
    }
    const text = cell('text')
    // La misma fecha y el mismo título son el mismo hito: volver a traer el archivo lo actualiza, no lo repite.
    const name = `${when.date} ${plain(title)}`
    const twin = (seen.get(name) ?? 0) + 1
    seen.set(name, twin)
    const area = plain(cell('area'))
    milestones.push({
      id: twin > 1 ? `${name} #${twin}` : name,
      date: when.date,
      title,
      text,
      kind: at.kind < 0 ? 'hito' : kindOfCell(cell('kind')),
      area: isArea(area) ? area : ((Object.keys(AREAS) as Area[]).find((a) => plain(AREAS[a]) === area) ?? areaOf(`${title} ${text}`)),
      importance: number(cell('importance'), 10),
      stars: starsIn(cell('stars')),
      top: yes(cell('top')),
      tags: cell('tags').split(/[,;|]/).map((t) => t.trim()).filter(Boolean),
      hidden: false,
      // Conserva el orden del archivo entre los de un mismo día.
      createdAt: now - i,
    })
  })
  return milestones.length ? { milestones, unreadable } : null
}

/** Guarda los hitos sin tocar ninguna hoja. Los que ya estaban se actualizan, y los quitados siguen quitados. */
export async function saveMilestones(list: Milestone[]): Promise<{ added: number; updated: number; undo: () => Promise<void> }> {
  const before = await db.transaction('rw', db.milestones, async () => {
    const found = await db.milestones.bulkGet(list.map((m) => m.id))
    await db.milestones.bulkPut(list.map((m, i) => ({ ...m, hidden: found[i]?.hidden ?? m.hidden, createdAt: found[i]?.createdAt ?? m.createdAt })))
    return found
  })
  const old = before.filter((m) => m !== undefined)
  return {
    added: list.length - old.length,
    updated: old.length,
    undo: () =>
      db.transaction('rw', db.milestones, async () => {
        await db.milestones.bulkDelete(list.map((m) => m.id))
        await db.milestones.bulkPut(old)
      }),
  }
}

type Written = Omit<Milestone, 'id' | 'hidden' | 'createdAt'>

/** Añade uno escrito a mano, sin pisar nunca otro con la misma fecha y título. */
export function addMilestone(input: Written): Promise<Milestone> {
  return db.transaction('rw', db.milestones, async () => {
    const name = `${input.date} ${plain(input.title)}`
    let id = name
    for (let n = 2; await db.milestones.get(id); n++) id = `${name} #${n}`
    const milestone = { ...input, id, hidden: false, createdAt: Date.now() }
    await db.milestones.add(milestone)
    return milestone
  })
}

/** Cambia uno que ya está. Conserva su identidad, aunque cambien la fecha o el título. */
export const editMilestone = (milestone: Milestone, input: Written) => db.milestones.put({ ...milestone, ...input })

export const toJson = (m: Milestone) => ({
  id: m.id,
  fecha: m.date,
  titulo: m.title,
  texto: m.text,
  tipo: m.kind,
  area: m.area,
  importancia: m.importance,
  estrellas: m.stars,
  top: m.top,
  etiquetas: m.tags,
  quitado: m.hidden,
  creado: new Date(m.createdAt).toISOString(),
})

/** Los hitos de una copia de seguridad. */
export function fromJson(raw: unknown): MilestoneFile {
  const file: MilestoneFile = { milestones: [], unreadable: 0 }
  for (const m of Array.isArray(raw) ? raw : []) {
    if (!isSheetKey(m?.fecha) || typeof m.id !== 'string' || typeof m.titulo !== 'string') {
      file.unreadable++
      continue
    }
    file.milestones.push({
      id: m.id,
      date: m.fecha,
      title: m.titulo,
      text: typeof m.texto === 'string' ? m.texto : '',
      kind: isKind(m.tipo) ? m.tipo : 'hito',
      area: isArea(m.area) ? m.area : 'personal',
      importance: limit(Number(m.importancia), 10),
      stars: limit(Number(m.estrellas), 3),
      top: m.top === true,
      tags: Array.isArray(m.etiquetas) ? m.etiquetas.filter((t: unknown) => typeof t === 'string') : [],
      hidden: m.quitado === true,
      createdAt: Date.parse(m.creado) || Date.now(),
    })
  }
  return file
}
