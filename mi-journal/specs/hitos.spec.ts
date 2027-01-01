import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { findWins, hideWin, roadmap } from '../src/achievements'
import { applyRestore, parseBackup, planRestore, toBackup } from '../src/backup'
import { parseCsv } from '../src/csv'
import { allDays, db, saveDay } from '../src/db'
import { addMilestone, editMilestone, milestonesFromCsv, saveMilestones } from '../src/milestones'

const CSV = `fecha,titulo,tipo,importancia,estrellas,top,etiquetas,descripcion
2026-06-06,Dos meses seguidos,Achievement,7,,,,Nunca lo había hecho
2026-06-05,"Segundo pago, con ""Acme""",Financial Milestone,10,2,sí,Payout; Grande,
2026-06-05,Me paso de riesgo,Failure,9,0,no,Fallo,Pierdo la cuenta
2026-01-02,Abro cuenta,Decision,3,,,,
sin fecha,Nada,Failure,1,,,,`
const read = (csv = CSV) => milestonesFromCsv(parseCsv(csv))!
const titles = async () => (await roadmap()).shown.map((w) => w.title)

beforeEach(async () => {
  await Promise.all([db.entries.clear(), db.photos.clear(), db.readings.clear(), db.milestones.clear()])
})

it('lee los hitos de un CSV', () => {
  const { milestones, unreadable } = read()
  expect(unreadable).toBe(1)
  expect(milestones.map((m) => [m.date, m.kind, m.importance, m.stars, m.top, m.tags])).toEqual([
    ['2026-06-06', 'logro', 7, 0, false, []], ['2026-06-05', 'dinero', 10, 2, true, ['Payout', 'Grande']],
    ['2026-06-05', 'fallo', 9, 0, false, ['Fallo']], ['2026-01-02', 'decision', 3, 0, false, []]])
  const other = read('Date,Title,Category,Impact,Stars,Description\n"Jun 5, 2026",Passed it,Lesson Learned,99,★★,Well').milestones[0]
  expect([other.date, other.kind, other.importance, other.stars, other.text]).toEqual(['2026-06-05', 'leccion', 10, 2, 'Well'])
})

it('un CSV de notas o de operaciones no es de hitos', () => {
  for (const csv of ['Fecha,Nota\n2026-12-28,Hola', 'Date,Title,Note\n2026-12-28,Lunes,Hola', 'Open Date,Symbol,Net P&L\n2026-12-28,NQ,350', 'Fecha,Titulo,Importancia\n03/04/2026,Ambigua,5']) {
    expect(milestonesFromCsv(parseCsv(csv)), csv).toBeNull()
  }
})

it('van al camino en orden, sin tocar las hojas, y conviven con lo escrito', async () => {
  await saveDay('2026-06-05', 'Conseguí mi cinturón azul.')
  const { added, undo } = await saveMilestones(read().milestones)
  expect(added).toBe(4)
  expect(await titles()).toEqual(['Dos meses seguidos', 'Segundo pago, con "Acme"', 'Me paso de riesgo', 'Conseguí mi cinturón azul', 'Abro cuenta'])
  expect(await db.entries.toArray()).toHaveLength(1)
  await undo()
  expect(await titles()).toEqual(['Conseguí mi cinturón azul'])
})

it('volver a traer el archivo actualiza sin repetir y respeta lo quitado', async () => {
  await saveMilestones(read().milestones)
  await hideWin((await roadmap()).shown[2])
  const again = await saveMilestones(read(CSV.replace('Nunca lo había hecho', 'Texto completo')).milestones)
  expect([again.added, again.updated]).toEqual([0, 4])
  const road = await roadmap()
  expect([road.shown.length, road.hidden.length, road.shown[0].quote]).toEqual([3, 1, 'Texto completo'])
  await again.undo()
  expect((await roadmap()).shown[0].quote).toBe('Nunca lo había hecho')
})

it('viajan en la copia de seguridad, aunque no haya nada escrito', async () => {
  await saveMilestones(read().milestones)
  await hideWin((await roadmap()).shown[2])
  const before = await db.milestones.toArray()
  const file = parseBackup(await (await toBackup(await allDays(), before)).text())
  expect([file.days.length, file.milestones.length, file.unreadable]).toEqual([0, 4, 0])
  expect((await planRestore(file.days, file.milestones)).milestones).toEqual([])
  await db.milestones.clear()
  const result = await applyRestore(await planRestore(file.days, file.milestones), new Map())
  expect(result.milestones).toBe(4)
  expect(await db.milestones.toArray()).toEqual(before)
  await result.undo()
  expect(await db.milestones.count()).toBe(0)
})

it('también entiende lo contado en presente o sin acentos', () => {
  for (const t of ['Consigo el máximo pago', 'Hoy alcance el nivel azul', 'Primera vez que tengo diez juntas', 'Alcanzo los 10K']) expect(findWins(t), t).toHaveLength(1)
  for (const t of ['No consigo dormir', 'Se lo llevó consigo', 'Casi alcanzo el bus', 'El alcance del proyecto']) expect(findWins(t), t).toEqual([])
})

it('se añaden y se editan a mano sin pisar otros', async () => {
  const input = { date: '2026-06-05', title: 'Segundo pago, con "Acme"', text: '', kind: 'logro', area: 'trading', importance: 5, stars: 1, top: false, tags: ['a'] } as const
  await saveMilestones(read().milestones)
  const twin = await addMilestone({ ...input, tags: [...input.tags] })
  expect(await db.milestones.count()).toBe(5)
  await editMilestone(twin, { ...input, tags: [], date: '2026-07-01', title: 'Otro título' })
  expect((await roadmap()).shown.map((w) => w.title).slice(0, 2)).toEqual(['Otro título', 'Dos meses seguidos'])
  // Un hito editado conserva su identidad: traer otra vez el archivo no lo repite.
  const first = (await db.milestones.toArray()).find((m) => m.title === 'Abro cuenta')!
  await editMilestone(first, { ...first, title: 'Abro mi cuenta' })
  expect((await saveMilestones(read().milestones)).added).toBe(0)
  expect(await db.milestones.count()).toBe(5)
})
