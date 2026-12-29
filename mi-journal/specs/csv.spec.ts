import { describe, expect, it } from 'vitest'
import { daysFromCsv, decode, detectOrder, guessColumns, parseCsv, parseMoment } from '../src/csv'

const read = (csv: string, order: 'dma' | 'mda' = 'dma') => {
  const table = parseCsv(csv)
  const guess = guessColumns(table)
  return { names: [table.headers[guess.date], guess.text.map((i) => table.headers[i])], ...daysFromCsv(table, guess, order) }
}
const brief = (r: ReturnType<typeof read>) => r.days.map((d) => [d.date, d.text])

describe('fechas de otras apps', () => {
  it.each([
    ['2026-12-28', 'dma'], ['2026/12/28 14:30', 'dma'], ['20261228', 'dma'], ['28/12/2026', 'dma'], ['28.12.26', 'dma'],
    ['12/28/2026 3:05 PM', 'mda'], ['28 de diciembre de 2026', 'dma'], ['Lunes, 28 de diciembre de 2026', 'dma'],
    ['28 dic. 2026', 'dma'], ['Monday, December 28, 2026 at 3:05 PM', 'dma'], ['Dec 28, 2026', 'dma'], ['28-Dec-2026', 'dma'],
  ] as const)('%s', (cell, order) => expect(parseMoment(cell, order)?.date).toBe('2026-12-28'))
  it('hora', () => {
    expect(parseMoment('12/28/2026 3:05 PM', 'mda')?.time).toBe(15 * 60 + 5)
    expect(parseMoment('28/12/2026 12:10 a. m.', 'dma')?.time).toBe(10)
    expect(parseMoment('2026-12-28', 'dma')?.time).toBeNull()
  })
  it('un instante con zona horaria cuenta como el día local', () => {
    const d = new Date(2026, 11, 28, 23, 30)
    expect(parseMoment(d.toISOString(), 'dma')?.date).toBe('2026-12-28')
    expect(parseMoment(String(d.getTime()), 'dma')?.date).toBe('2026-12-28')
  })
  it('rechaza lo que no es una fecha', () => {
    for (const c of ['', 'hola', '31/02/2026', '12', 'mayo', 'Fui 3 veces']) expect(parseMoment(c, 'dma'), c).toBeNull()
  })
  it('no adivina entre día/mes y mes/día', () => {
    expect(detectOrder(['03/04/2026', '05/06/2026'])).toBeNull()
    expect(detectOrder(['03/04/2026', '25/06/2026'])).toBe('dma')
    expect(detectOrder(['03/04/2026', '06/25/2026'])).toBe('mda')
    expect(detectOrder(['2026-03-04'])).toBe('dma')
  })
})

describe('archivos de otras apps', () => {
  it('Daylio: ordena por hora y limpia el HTML', () => {
    const r = read(
      'full_date,date,weekday,time,mood,activities,note_title,note\n' +
        '2026-12-28,December 28,Monday,9:00 PM,good,"gym | family",Noche,"Cené bien<br>y dormí &amp; ya"\n' +
        '2026-12-28,December 28,Monday,8:00 AM,meh,work,,"Café, y a trabajar"\n' +
        '2026-12-27,December 27,Sunday,8:00 AM,meh,work,,\n',
    )
    expect(r.names).toEqual(['full_date', ['note_title', 'note']])
    expect(brief(r)).toEqual([['2026-12-28', 'Café, y a trabajar\n\nNoche\nCené bien\ny dormí & ya']])
    expect(r.empty).toBe(1)
  })
  it('Excel en español: punto y coma, y saltos dentro de la celda', () => {
    expect(brief(read('Fecha;Notas\r\n28/12/2026;"uno\r\ndos; ""tres"""\r\n'))).toEqual([['2026-12-28', 'uno\ndos; "tres"']])
  })
  it('columnas con nombres desconocidos', () => {
    const r = read('id\tcuándo\tqué pasó\n1\tDec 28, 2026\tUn día largo y bueno\n2\tayer\tOtro\n')
    expect(r.names).toEqual(['cuándo', ['qué pasó']])
    expect([r.days.length, r.undated]).toEqual([1, 1])
  })
  it('su propio CSV vuelve igual', () => {
    const r = read('\uFEFF"fecha","titulo","texto"\r\n"2026-12-28","Lunes, 28 de diciembre de 2026","hola, ñ"\r\n')
    expect(brief(r)).toEqual([['2026-12-28', 'hola, ñ']])
  })
  it('archivos antiguos en Windows-1252', () => {
    expect(decode(new Uint8Array([0x61, 0xf1, 0x6f]).buffer)).toBe('año')
    expect(decode(new TextEncoder().encode('año').buffer)).toBe('año')
  })
  it('avisa si no hay tabla', () => expect(() => parseCsv('hola\nmundo')).toThrow('No encuentro una tabla'))
})
