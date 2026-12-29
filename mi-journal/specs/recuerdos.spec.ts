import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { copyReminder } from '../src/copy'
import { daysOf, weekdayIndex } from '../src/dates'
import { db, writtenDays } from '../src/db'
import { memoriesOf, memoryLabel } from '../src/memories'

const DAY = 86_400_000
const now = new Date(2026, 11, 29, 12).getTime()
const put = (date: string, text: string, updatedAt = now) => db.entries.put({ date, text, createdAt: updatedAt, updatedAt })
const photo = (date: string, createdAt = now) =>
  db.photos.put({ id: `f-${date}`, date, width: 4, height: 3, createdAt, bytes: new Uint8Array([0xff, 0xd8]) })
const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
} as Storage

beforeEach(async () => {
  store.clear()
  await db.entries.clear()
  await db.photos.clear()
})

it('trae el mismo día del mes anterior y de los años que tengan algo', async () => {
  await put('2026-11-29', 'hace un mes')
  await put('2025-12-29', ' hace un año\n')
  await put('2024-12-29', '   ')
  await photo('2023-12-29')
  await put('2025-12-28', 'otro día')
  await put('2027-12-29', 'futuro')
  const found = await memoriesOf('2026-12-29')
  expect(found.map((m) => [m.date, m.years, m.text, !!m.photo])).toEqual([
    ['2026-11-29', 0, 'hace un mes', false],
    ['2025-12-29', 1, 'hace un año', false],
    ['2023-12-29', 3, '', true],
  ])
  expect(memoryLabel(0, true)).toBe('Hace un mes')
  expect(memoryLabel(2, false)).toBe('2 años antes')
  expect(memoryLabel(1, false)).toBe('Un año antes')
})

it('no inventa fechas: ni 31 de noviembre ni 29 de febrero', async () => {
  await put('2026-12-01', 'no toca')
  await put('2027-03-01', 'tampoco')
  await put('2024-02-29', 'bisiesto')
  expect(await memoriesOf('2026-12-31')).toEqual([])
  expect((await memoriesOf('2028-02-29')).map((m) => m.date)).toEqual(['2024-02-29'])
})

it('recuerda la copia solo cuando hace falta', async () => {
  await put('2026-12-01', 'a')
  await put('2026-12-02', 'b')
  expect(await copyReminder(now)).toBeNull()
  await photo('2026-12-03')
  expect(await copyReminder(now)).toBe('Aún no tienes ninguna copia de tu journal.')

  store.set('mi-journal:ultima-copia', String(now - 13 * DAY))
  expect(await copyReminder(now)).toBeNull()
  store.set('mi-journal:ultima-copia', String(now - 22 * DAY))
  expect(await copyReminder(now)).toBe('Tu última copia es de hace 3 semanas.')
  // Las copias anotadas por versiones anteriores llevan solo el día.
  store.set('mi-journal:ultima-copia', '2026-09-20')
  expect(await copyReminder(now)).toBe('Tu última copia es de hace 3 meses.')

  store.set('mi-journal:copia-luego', String(now + 1))
  expect(await copyReminder(now)).toBeNull()
  store.set('mi-journal:copia-luego', String(now - 1))
  expect(await copyReminder(now)).not.toBeNull()
  // Sin nada nuevo desde la última copia no hay nada que recordar.
  expect(await copyReminder(now + 1)).not.toBeNull()
  store.set('mi-journal:ultima-copia', String(now))
  expect(await copyReminder(now + 60 * DAY)).toBeNull()
})

it('el año se arma con meses completos y marca texto y fotos', async () => {
  expect(daysOf('2028-02')).toHaveLength(29)
  expect(weekdayIndex('2026-11-01')).toBe(6)
  await put('2026-01-01', 'x')
  await put('2026-05-05', ' ')
  await photo('2026-12-31')
  const w = await writtenDays('2026-01-01', '2026-12-31')
  expect([[...w.text], [...w.photos]]).toEqual([['2026-01-01'], ['2026-12-31']])
})
