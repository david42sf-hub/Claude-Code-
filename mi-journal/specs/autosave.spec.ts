import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
})
const { edit, flush, recoverDraft, unsavedText } = await import('../src/autosave')
const { db, saveDay } = await import('../src/db')

beforeEach(async () => {
  store.clear()
  await db.entries.clear()
})

it('si falla un guardado, el texto no se pierde y se reintenta', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const fail = () => {
    throw new Error('disco lleno')
  }
  db.entries.hook('creating', fail)
  edit('2026-01-01', 'importante')
  expect(await flush()).toBe(false)
  expect(unsavedText('2026-01-01')).toBe('importante')
  db.entries.hook('creating').unsubscribe(fail)
  expect(await flush()).toBe(true)
  expect((await db.entries.get('2026-01-01'))?.text).toBe('importante')
})

it('guarda solo, sin llamar a flush', async () => {
  edit('2026-01-02', 'a')
  edit('2026-01-02', 'ab')
  await vi.waitFor(async () => expect((await db.entries.get('2026-01-02'))?.text).toBe('ab'), 2000)
})

it('recupera un borrador, pero nunca encima de algo más reciente', async () => {
  const draft = (at: number) => store.set('mi-journal:borrador', JSON.stringify({ at, unsaved: { '2026-01-03': 'borrador' } }))
  draft(Date.now())
  await recoverDraft()
  expect((await db.entries.get('2026-01-03'))?.text).toBe('borrador')
  await saveDay('2026-01-03', 'más reciente')
  draft(Date.now() - 60_000)
  await recoverDraft()
  expect((await db.entries.get('2026-01-03'))?.text).toBe('más reciente')
})
