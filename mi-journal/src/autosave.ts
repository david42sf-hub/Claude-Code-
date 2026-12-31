import { useSyncExternalStore } from 'react'
import { db, saveDay } from './db'
import { isSheetKey, type DayKey } from './dates'

/**
 * Autoguardado. Lo escrito queda en `pending` hasta que IndexedDB confirma; si un guardado
 * falla, vuelve a `pending` y se reintenta. Si la app se cierra con algo a medias, queda un
 * borrador en localStorage (que es síncrono) y se recupera al abrir.
 */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

const PAUSE = 500 // ms sin teclear
const MAX_WAIT = 3000 // ms escribiendo sin parar
const DRAFT = 'mi-journal:borrador'

const pending = new Map<DayKey, string>()
const inFlight = new Map<DayKey, string>()
const savedAt = new Map<DayKey, number>()
let timer: ReturnType<typeof setTimeout> | undefined
let firstEdit = 0
let chain: Promise<void> = Promise.resolve()

let status: SaveStatus = 'idle'
const listeners = new Set<() => void>()
function setStatus(next: SaveStatus) {
  if (status === next) return
  status = next
  listeners.forEach((l) => l())
}
export function useSaveStatus(): SaveStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}
export const resetStatus = () => {
  if (status === 'saved') setStatus('idle')
}

/** Texto aún sin confirmar de un día, si lo hay. */
export const unsavedText = (date: DayKey) => pending.get(date) ?? inFlight.get(date)

/** ¿Este dato leído de la base es anterior a lo último que guardamos? */
export const isStale = (date: DayKey, updatedAt: number) => updatedAt < (savedAt.get(date) ?? 0)

export function edit(date: DayKey, text: string) {
  if (pending.size === 0) firstEdit = Date.now()
  pending.set(date, text)
  setStatus('saving')
  clearTimeout(timer)
  timer = setTimeout(() => void flush(), Math.max(0, Math.min(PAUSE, firstEdit + MAX_WAIT - Date.now())))
}

/** Guarda ya lo pendiente. Termina cuando está en la base (o ha fallado, y entonces devuelve false). */
export async function flush(): Promise<boolean> {
  clearTimeout(timer)
  chain = chain.then(async () => {
    const jobs = [...pending]
    pending.clear()
    if (jobs.length === 0) return
    let failed = false
    for (const [date, text] of jobs) {
      inFlight.set(date, text)
      try {
        const started = Date.now()
        await saveDay(date, text)
        savedAt.set(date, started)
      } catch (e) {
        console.error('No se pudo guardar', e)
        failed = true
        if (!pending.has(date)) pending.set(date, text)
      }
      inFlight.delete(date)
    }
    if (failed) setStatus('error')
    else if (pending.size === 0) {
      localStorage.removeItem(DRAFT)
      setStatus('saved')
    }
  })
  await chain
  return pending.size === 0
}

function writeDraft() {
  const unsaved = Object.fromEntries([...inFlight, ...pending])
  if (Object.keys(unsaved).length === 0) return
  try {
    localStorage.setItem(DRAFT, JSON.stringify({ at: Date.now(), unsaved }))
  } catch {
    // Sin espacio en localStorage: queda el guardado normal, que ya está en marcha.
  }
}

export function saveOnLeave() {
  const leave = () => {
    writeDraft()
    void flush()
  }
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && leave())
  window.addEventListener('pagehide', leave)
}

/** Recupera lo que quedó a medias la última vez, salvo que el día se haya guardado después. */
export async function recoverDraft() {
  const raw = localStorage.getItem(DRAFT)
  if (!raw) return
  let draft: { at: number; unsaved: Record<string, string> }
  try {
    draft = JSON.parse(raw)
  } catch {
    localStorage.removeItem(DRAFT)
    return
  }
  for (const [date, text] of Object.entries(draft.unsaved)) {
    if (!isSheetKey(date)) continue
    const entry = await db.entries.get(date)
    if (!entry || entry.updatedAt < draft.at) await saveDay(date, text)
  }
  localStorage.removeItem(DRAFT)
}
