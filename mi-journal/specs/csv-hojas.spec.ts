import { describe, expect, it } from 'vitest'
import { daysFromCsv, guessColumns, kindWord, parseCsv, parseMoment, parsePeriod } from '../src/csv'

const read = (csv: string, raise = true) => {
  const table = parseCsv(csv)
  const r = daysFromCsv(table, guessColumns(table), 'dma', raise)
  return { ...r, sheets: r.days.map((d) => [d.date, d.text]) }
}

describe('reconoce meses y años enteros', () => {
  it.each(['2026-12', '12/2026', '2026/12', 'Diciembre 2026', 'diciembre de 2026', 'Dec 2026', '2026 December', 'dic-26', "Dec '26", 'Mes 12 2026', 'Resumen de diciembre de 2026', 'Mensual: Diciembre 2026'])(
    '%s', (c) => expect(parsePeriod(c)).toBe('2026-12'))
  it.each(['2026', 'Año 2026', 'Resumen anual 2026', '2026 Yearly Review'])('%s', (c) => expect(parsePeriod(c)).toBe('2026'))
  it.each(['', '1.1985', '13/2026', 'Dec 26', 'Mensual 2026', 'Diciembre', '350', 'Compré NQ en 2026', '2026-W52', 'mayo 99', '1999.25'])(
    'no: %s', (c) => expect(parsePeriod(c)).toBeNull())
  it('un día concreto sigue siendo un día', () => {
    for (const c of ['28 Dec 2026', '2026-12-28', 'Dec 28, 2026']) expect(parseMoment(c, 'dma')?.date).toBe('2026-12-28')
    expect(parseMoment('32 dic 2026', 'dma')).toBeNull()
  })
  it('palabras de tipo', () => {
    expect(['Mensual', 'Resumen del mes', 'Diario mensual', 'Yearly review', 'Año', 'Daily', 'Semanal'].map(kindWord)).toEqual(['mes', 'mes', 'mes', 'anio', 'anio', 'dia', 'dia'])
    expect(['', 'Long', 'Buen mes', 'Resumen', 'constructor', 'mes y año'].map(kindWord)).toEqual([null, null, null, null, null, null])
  })
})

describe('cada nota va sola a su hoja', () => {
  const wanted = [['2026', 'Un gran año'], ['2026-12', 'Buen mes'], ['2026-12-28', 'Buen día']]
  it('fechas de distinto tamaño en la misma columna', () => {
    expect(read('Fecha,Nota\n28/12/2026,Buen día\nDiciembre 2026,Buen mes\n2026,Un gran año').sheets).toEqual(wanted)
    expect(read('Periodo,Nota\n2026,Un gran año').sheets).toEqual([['2026', 'Un gran año']])
  })
  it('año, mes y día en columnas sueltas', () => {
    expect(read('Año;Mes;Día;Nota\n2026;Diciembre;28;Buen día\n2026;12;;Buen mes\n2026;;;Un gran año').sheets).toEqual(wanted)
    expect(read('Year,Month,Note\n2026,Dec,Buen mes').sheets).toEqual([['2026-12', 'Buen mes']])
    const bad = read('Año,Mes,Día,Nota\n2026,2,30,No existe\n2026,,5,Sin mes\n2026,2,1,Bien')
    expect([bad.undated, bad.sheets]).toEqual([2, [['2026-02-01', 'Bien']]])
  })
  it('una columna dice el tipo', () => {
    const csv = 'Fecha,Tipo,Nota\n2026-12-28,Diario,Buen día\n2026-12-31,Mensual,Buen mes\n2026-12-31,Anual,Un gran año'
    expect(read(csv).sheets).toEqual(wanted)
    expect(read(csv).raised).toBe(2)
    expect(read(csv, false).sheets).toEqual([['2026-12-28', 'Buen día'], ['2026-12-31', 'Buen mes\n\nUn gran año']])
  })
  it('lo dice el título, aunque la fecha sea la del día en que se escribió', () => {
    expect(read('Date,Title,Note\n2026-12-28,Lunes,Buen día\n2027-01-01,Diciembre 2026,Buen mes\n2026-12-31,Yearly review,Un gran año').sheets).toEqual([
      ['2026', 'Yearly review\nUn gran año'], ['2026-12', 'Diciembre 2026\nBuen mes'], ['2026-12-28', 'Lunes\nBuen día']])
  })
  it('varias notas del mismo mes quedan en orden de fecha', () => {
    expect(read('Fecha,Hora,Tipo,Nota\n2026-12-20,08:00,Mensual,Dos\n2026-12-10,21:00,Mensual,Uno').sheets).toEqual([['2026-12', 'Uno\n\nDos']])
  })
  it('un CSV de trading se queda en sus días', () => {
    const r = read('Open Date,Year,Month,Type,Price,Notes\n2026-12-28,2026,12,Long,1.1985,Entré tarde\n2026-12-29,2026,12,Short,1.2001,Paciencia')
    expect(r.sheets).toEqual([['2026-12-28', 'Entré tarde'], ['2026-12-29', 'Paciencia']])
  })
})
