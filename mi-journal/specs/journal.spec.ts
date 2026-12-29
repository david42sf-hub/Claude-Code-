import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { beforeEach, describe, expect, it } from 'vitest'
import { applyRestore, parseBackup, planRestore, toBackup, type Choice } from '../src/backup'
import { addDays, addMonths, isDayKey, longDate, monthGrid, toKey } from '../src/dates'
import { allDays, db, deleteDay, joinTexts, saveDay, undeleteDay, type Entry } from '../src/db'
import { baseName, exportDays, fileName, pick, toCsv, toMd, toTxt } from '../src/export'
import { readCoverage } from '../src/export/cmap'
import { search } from '../src/search'

const day = (date: string, text: string): Entry => ({ date, text, createdAt: 1, updatedAt: 1 })
const textOf = async (date: string) => (await db.entries.get(date))?.text

beforeEach(() => db.entries.clear())

describe('fechas', () => {
  it('usa la fecha local, también cerca de medianoche', () => {
    expect(toKey(new Date(2026, 11, 28, 23, 59))).toBe('2026-12-28')
    expect(toKey(new Date(2026, 11, 29, 0, 1))).toBe('2026-12-29')
  })
  it('escribe la fecha completa', () => {
    expect(longDate('2026-12-28')).toBe('Lunes, 28 de diciembre de 2026')
    expect(longDate('2026-02-11')).toBe('Miércoles, 11 de febrero de 2026')
  })
  it('pasa de día y de mes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
  })
  it('la semana del calendario empieza en lunes', () => {
    const grid = monthGrid('2026-12')
    expect(grid[0]).toBe('2026-11-30')
    expect(grid[1]).toBe('2026-12-01')
    expect(monthGrid('2026-06')[0]).toBe('2026-06-01') // junio de 2026 empieza en lunes
    expect(monthGrid('2026-11')[6]).toBe('2026-11-01') // y noviembre, en domingo
  })
  it('rechaza fechas imposibles', () => {
    expect(isDayKey('2026-02-30')).toBe(false)
    expect(isDayKey('2026-2-3')).toBe(false)
    expect(isDayKey('2026-02-28')).toBe(true)
  })
})

describe('buscador', () => {
  const days = [day('2026-01-01', 'Caminé por el jardín con Íñigo'), day('2026-01-02', 'Un año más; canción nueva')]
  it('ignora tildes y mayúsculas, pero distingue la ñ', () => {
    expect(search(days, 'JARDIN').map((r) => r.date)).toEqual(['2026-01-01'])
    expect(search(days, 'cancion año').map((r) => r.date)).toEqual(['2026-01-02'])
    expect(search(days, 'ano')).toEqual([])
  })
  it('resalta el texto original', () => {
    expect(search(days, 'camine')[0].snippet.find((p) => p.hit)?.text).toBe('Caminé')
  })
})

describe('borrar y deshacer', () => {
  it('devuelve el texto', async () => {
    await saveDay('2026-01-01', 'hola')
    const gone = await deleteDay('2026-01-01')
    expect(await allDays()).toEqual([])
    await undeleteDay(gone!)
    expect(await textOf('2026-01-01')).toBe('hola')
  })
  it('no pisa lo que se escribió después de borrar', async () => {
    await saveDay('2026-01-01', 'viejo')
    const gone = await deleteDay('2026-01-01')
    await saveDay('2026-01-01', 'nuevo')
    await undeleteDay(gone!)
    expect(await textOf('2026-01-01')).toBe('viejo\n\nnuevo')
  })
})

describe('descargas', () => {
  const days = [day('2025-12-31', 'a'), day('2026-01-05', 'uno\ndos\n\ntres "x", ñ'), day('2026-02-01', 'c')]
  it('elige los días', () => {
    const dates = (s: Parameters<typeof pick>[1]) => pick(days, s).map((d) => d.date)
    expect(dates({ kind: 'dia', date: '2026-01-05' })).toEqual(['2026-01-05'])
    expect(dates({ kind: 'marcados', dates: new Set(['2025-12-31', '2026-02-01']) })).toEqual(['2025-12-31', '2026-02-01'])
    expect(dates({ kind: 'rango', from: '2025-12-31', to: '2026-01-05' })).toEqual(['2025-12-31', '2026-01-05'])
    expect(dates({ kind: 'mes', month: '2026-01' })).toEqual(['2026-01-05'])
    expect(dates({ kind: 'anio', year: '2026' })).toEqual(['2026-01-05', '2026-02-01'])
    expect(dates({ kind: 'todo' })).toHaveLength(3)
  })
  it('pone nombres claros', () => {
    expect(fileName(baseName([days[1]], { kind: 'dia', date: '2026-12-28' }), 'pdf', false)).toBe('journal_2026-12-28.pdf')
    expect(fileName(baseName(days, { kind: 'mes', month: '2026-12' }), 'docx', true)).toBe('journal_2026-12_docx.zip')
    expect(baseName(days, { kind: 'todo' })).toBe('journal_completo_2025-12-31_a_2026-02-01')
  })
  it('TXT, Markdown y CSV', () => {
    expect(toTxt([days[0]])).toBe(`Miércoles, 31 de diciembre de 2025\n${'='.repeat(34)}\n\na\n`)
    expect(toMd([days[1]])).toBe('# Lunes, 5 de enero de 2026\n\nuno  \ndos\n\ntres "x", ñ\n')
    expect(toCsv([days[1]])).toBe(
      '\uFEFF"fecha","titulo","texto"\r\n"2026-01-05","Lunes, 5 de enero de 2026","uno\ndos\n\ntres ""x"", ñ"\r\n',
    )
  })
  it('ZIP con un archivo por día', async () => {
    const { name, blob } = await exportDays(days, 'journal_x', 'txt', true)
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    expect(name).toBe('journal_x_txt.zip')
    expect(Object.keys(files)).toEqual(['journal_2025-12-31.txt', 'journal_2026-01-05.txt', 'journal_2026-02-01.txt'])
    expect(strFromU8(files['journal_2026-01-05.txt'])).toContain('ñ')
  })
  it('sabe qué letras dibuja la fuente del PDF', () => {
    const load = (f: string) => {
      const b = readFileSync(`node_modules/${f}`)
      return readCoverage(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer)
    }
    const literata = load('@expo-google-fonts/literata/400Regular/Literata_400Regular.ttf')
    for (const c of 'áéíóúüñÁÉÍÓÚÜÑ¿¡«»—…€') expect(literata(c.codePointAt(0)!), c).toBe(true)
    expect(literata('😀'.codePointAt(0)!)).toBe(false)
    expect(load('@expo-google-fonts/noto-emoji/400Regular/NotoEmoji_400Regular.ttf')('😀'.codePointAt(0)!)).toBe(true)
  })
})

describe('copia de seguridad', () => {
  it('va y vuelve igual', () => {
    const days = [{ date: '2026-01-05', text: 'mañana\n  "así" 😀', createdAt: 1000, updatedAt: 2000 }]
    expect(parseBackup(toBackup(days))).toEqual({ days, unreadable: 0 })
  })
  it('rechaza archivos ajenos y cuenta lo que no entiende', () => {
    expect(() => parseBackup('hola')).toThrow('JSON')
    expect(() => parseBackup('{"a":1}')).toThrow('no es una copia')
    expect(() => parseBackup('null')).toThrow('no es una copia')
    const r = parseBackup('{"dias":[null,{"fecha":"2026-02-30","texto":"x"},{"fecha":"2026-02-01","texto":"y"}]}')
    expect([r.days.length, r.unreadable]).toEqual([1, 2])
  })
  it('conserva, reemplaza o une, y se puede deshacer', async () => {
    for (const d of ['01', '02', '03', '04', '09']) await saveDay(`2026-01-${d}`, `actual ${d}`)
    const before = await allDays()
    const file = [...['01', '02', '03'].map((d) => day(`2026-01-${d}`, `archivo ${d}`)), day('2026-01-04', 'actual 04'), day('2026-01-05', 'nuevo')]
    const plan = await planRestore(file)
    expect([plan.fresh.length, plan.same, plan.conflicts.length]).toEqual([1, 1, 3])
    await expect(applyRestore(plan, new Map())).rejects.toThrow('Falta decidir')
    expect(await allDays()).toEqual(before)

    const choices = new Map<string, Choice>([['2026-01-01', 'conservar'], ['2026-01-02', 'reemplazar'], ['2026-01-03', 'unir']])
    const result = await applyRestore(plan, choices)
    expect((await allDays()).map((d) => d.text)).toEqual([
      'actual 01', 'archivo 02', 'actual 03\n\narchivo 03', 'actual 04', 'nuevo', 'actual 09',
    ])
    await result.undo()
    expect(await allDays()).toEqual(before)
  })
  it('no reemplaza un texto distinto del que se mostró al preguntar', async () => {
    await saveDay('2026-01-01', 'mostrado')
    const plan = await planRestore([day('2026-01-01', 'archivo')])
    await saveDay('2026-01-01', 'mostrado y algo más')
    await applyRestore(plan, new Map([['2026-01-01', 'reemplazar']]))
    expect(await textOf('2026-01-01')).toBe('mostrado y algo más\n\narchivo')
  })
  it('unir dos veces no repite texto', () => {
    expect(joinTexts(joinTexts('a1', 'b2'), 'b2')).toBe('a1\n\nb2')
  })
})
