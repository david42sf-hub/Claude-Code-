import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { applyRestore, parseBackup, planRestore, toBackup } from '../src/backup'
import { daysFromCsv, guessColumns, parseCsv } from '../src/csv'
import { addSheets, countSheets, firstDay, isSheetKey, kindOf, lastDay, longDate, sheetAs } from '../src/dates'
import { allDays, db, deleteDay, filled, saveDay, undeleteDay, writtenDays } from '../src/db'
import { baseName, pick, toCsv, toTxt } from '../src/export'
import { memoriesOf } from '../src/memories'

const SHEETS = { '2026': 'Mi año', '2026-12': 'Mi diciembre', '2026-12-29': 'Mi día', '2025': 'El año pasado', '2025-12': 'Otro diciembre' }
const keys = async () => (await allDays()).map((d) => d.date)

beforeEach(async () => {
  await db.entries.clear()
  await db.photos.clear()
  for (const [key, text] of Object.entries(SHEETS)) await saveDay(key, text)
})

it('reconoce, nombra y recorre hojas de día, mes y año', () => {
  expect(['2026-12-29', '2026-12', '2026'].map(kindOf)).toEqual(['dia', 'mes', 'anio'])
  expect(['2026', '2026-12', '2028-02-29'].every(isSheetKey)).toBe(true)
  expect(['2026-13', '2026-00', '2026-02-29', '26', '2026-1', '', null].some(isSheetKey)).toBe(false)
  expect(longDate('2026-12')).toBe('Diciembre de 2026')
  expect(longDate('2026')).toBe('Año 2026')
  expect(addSheets('2026-12', 1)).toBe('2027-01')
  expect(addSheets('2026', -1)).toBe('2025')
  expect([firstDay('2028-02'), lastDay('2028-02'), firstDay('2026'), lastDay('2026')]).toEqual(['2028-02-01', '2028-02-29', '2026-01-01', '2026-12-31'])
  expect(countSheets(['2026-12-28', '2026-12-29', '2026-12', '2026'])).toBe('2 días, 1 hoja de mes y 1 hoja de año')
  expect(countSheets([])).toBe('0 días')
})

it('al volver al día regresa al último abierto si es de ese mes o año', () => {
  expect(sheetAs('mes', '2026-12-29', [])).toBe('2026-12')
  expect(sheetAs('dia', '2026-12', ['2026-12-10', '2026-12-29'])).toBe('2026-12-10')
  expect(sheetAs('dia', '2026', ['2025-03-01', '2026-12-29'])).toBe('2026-12-29')
  expect(sheetAs('mes', '2024', ['2026-12-29'])).toBe('2024-01')
})

it('las hojas conviven con los días sin contarse como días', async () => {
  expect(await keys()).toEqual(['2025', '2025-12', '2026', '2026-12', '2026-12-29'])
  expect([...(await writtenDays('2026-01-01', '2026-12-31')).text]).toEqual(['2026-12-29'])
  expect([...(await writtenDays('2025-11-24', '2026-01-04')).text]).toEqual([])
  expect([...(await filled(['2026-12', '2024']))]).toEqual(['2026-12'])
  expect((await memoriesOf('2026')).map((m) => [m.date, m.years])).toEqual([['2025', 1]])
  expect((await memoriesOf('2026-12')).map((m) => m.date)).toEqual(['2025-12'])
})

it('borrar la hoja del mes no toca sus días, y se puede deshacer', async () => {
  const removed = await deleteDay('2026-12')
  expect(await keys()).toEqual(['2025', '2025-12', '2026', '2026-12-29'])
  await undeleteDay(removed)
  expect((await db.entries.get('2026-12'))?.text).toBe('Mi diciembre')
})

it('se descargan con su mes y su año; en un rango, solo si caben enteras', async () => {
  const days = await allDays()
  const dates = (s: Parameters<typeof pick>[1]) => pick(days, s).map((d) => d.date)
  expect(dates({ kind: 'mes', month: '2026-12' })).toEqual(['2026-12', '2026-12-29'])
  expect(dates({ kind: 'anio', year: '2026' })).toEqual(['2026', '2026-12', '2026-12-29'])
  expect(dates({ kind: 'dia', date: '2026-12' })).toEqual(['2026-12'])
  expect(dates({ kind: 'rango', from: '2025-12-15', to: '2026-12-31' })).toEqual(['2026', '2026-12', '2026-12-29'])
  expect(dates({ kind: 'rango', from: '2026-12-02', to: '2027-01-31' })).toEqual(['2026-12-29'])
  expect(baseName(pick(days, { kind: 'dia', date: '2026-12' }), { kind: 'dia', date: '2026-12' })).toBe('journal_hoja_2026-12')
  expect(baseName(days, { kind: 'todo' })).toBe('journal_completo_2026-12-29')
  expect(toTxt(pick(days, { kind: 'dia', date: '2026' }))).toBe('Año 2026\n========\n\nMi año\n')
})

it('van y vuelven en la copia de seguridad y en CSV', async () => {
  const days = await allDays()
  const file = await (await toBackup(days)).text()
  await db.entries.clear()
  const read = parseBackup(file)
  expect(read.unreadable).toBe(0)
  expect((await applyRestore(await planRestore(read.days), new Map())).added).toBe(5)
  expect((await db.entries.get('2026'))?.text).toBe('Mi año')

  const table = parseCsv(toCsv(days))
  const back = daysFromCsv(table, guessColumns(table), 'dma')
  expect(back.undated).toBe(0)
  expect(back.days.map((d) => d.date)).toEqual(['2025', '2025-12', '2026', '2026-12', '2026-12-29'])
})

it('en el CSV de otra app, la columna del año no se confunde con la fecha', () => {
  const table = parseCsv('Year,Day,Note\n2026,29/12/2026,Hola\n2026,30/12/2026,Adiós')
  const guess = guessColumns(table)
  expect(guess.date).toBe(1)
  expect(daysFromCsv(table, guess, 'dma').days.map((d) => d.date)).toEqual(['2026-12-29', '2026-12-30'])
})
