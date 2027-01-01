import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { batches, findWins, hideWin, parseWins, promptFor, readWins, roadmap, showWin } from '../src/achievements'
import { applyRestore, parseBackup, planRestore, toBackup } from '../src/backup'
import { allDays, db, deleteDay, saveDay, undeleteDay } from '../src/db'

const titles = async () => (await roadmap()).shown.map((w) => [w.date, w.title])

beforeEach(async () => {
  await Promise.all([db.entries.clear(), db.photos.clear(), db.readings.clear()])
})

describe('lee logros en el dispositivo', () => {
  it.each([
    ['Hoy conseguí mi primer payout.', 'trading'], ['Pasé la evaluación de la cuenta de fondeo', 'trading'], ['Cumplí mi plan de trading toda la semana', 'trading'],
    ['Corrí 10 km, nuevo récord.', 'deporte'], ['Gané el torneo de boxeo', 'deporte'], ['Por fin logre hacer 20 dominadas', 'deporte'],
    ['Terminé de pie y completé la media maratón', 'deporte'], ['He terminado el curso', 'trabajo'], ['Me ascendieron en el trabajo', 'trabajo'],
    ['Logré leer la Biblia entera', 'fe'], ['Logramos ahorrar para la boda', 'familia'], ['Superé mi miedo a hablar en público', 'personal'],
    ['I finally passed the exam', 'trabajo'], ['No fue fácil, pero lo conseguí', 'personal'], ['Bajé 5 kilos', 'deporte'],
  ])('%s', (text, area) => expect(findWins(text).map((w) => w.area)).toEqual([area]))
  it.each([
    'No conseguí dormir', 'Casi gané la pelea', 'Quiero que logre su meta', 'Ojalá gane mañana', '¿Gané algo con esto?', 'Si logré algo fue por Dios', 'Hoy cumplí 30 años',
    'Terminé el día cansado', 'Gané $350 en NQ', 'Gané 300 dólares', 'Terminé cansado', 'Mañana voy a conseguir el récord', 'Todavía no he terminado el curso', 'Symbol: NQ\nNet P&L: 350.5', 'Pasé la tarde en casa', '',
  ])('no: %s', (text) => expect(findWins(text)).toEqual([]))
  it('saca solo la frase que toca', () => {
    expect(findWins('Día gris.\n- conseguí mi cinturón azul. Luego cené.').map((w) => [w.title, w.quote])).toEqual([['Conseguí mi cinturón azul', '- conseguí mi cinturón azul.']])
    const long = findWins(`Conseguí ${'muchas cosas buenas '.repeat(20)}`)[0].title
    expect(long.length).toBeLessThanOrEqual(111)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('el camino', () => {
  it('va de lo más reciente a lo más antiguo, con los meses y años al cerrar su tiempo', async () => {
    await saveDay('2026-12-28', 'Conseguí A')
    await saveDay('2026-12', 'Conseguí B')
    await saveDay('2026', 'Conseguí C')
    await saveDay('2025-03-01', 'Conseguí D. Conseguí A')
    expect(await titles()).toEqual([['2026', 'Conseguí C'], ['2026-12', 'Conseguí B'], ['2026-12-28', 'Conseguí A'], ['2025-03-01', 'Conseguí D']])
    expect((await roadmap()).first).toBe('2025-03-01')
  })
  it('se puede quitar y volver a poner sin tocar el texto', async () => {
    await saveDay('2026-12-28', 'Conseguí A. Logré B.')
    const win = (await roadmap()).shown[0]
    await hideWin(win)
    expect(await titles()).toEqual([['2026-12-28', 'Logré B']])
    expect((await roadmap()).hidden.map((w) => w.title)).toEqual(['Conseguí A'])
    await showWin(win)
    expect((await roadmap()).shown).toHaveLength(2)
    expect((await db.entries.get('2026-12-28'))?.text).toBe('Conseguí A. Logré B.')
  })
})

describe('lectura con Claude', () => {
  const answer = (list: unknown) => async () => '```json\n' + JSON.stringify(list) + '\n```'
  const win = { fecha: '2026-12-28', titulo: 'Aguantó tres asaltos', cita: 'Aguanté  los tres asaltos', area: 'deporte' }

  it('solo acepta lo que está escrito en esa hoja', () => {
    const pieces = [{ date: '2026-12-28', text: 'Aguanté los\ntres asaltos sin parar.' }]
    const list = [win, { ...win, cita: 'Gané la pelea' }, { ...win, fecha: '2026-12-27' }, { ...win, titulo: '' }, null, { ...win, area: 'otra' }]
    expect(parseWins(JSON.stringify(list), pieces).map((w) => w.area)).toEqual(['deporte', 'personal'])
    expect(parseWins('[]', pieces)).toEqual([])
    expect(() => parseWins('Lo siento', pieces)).toThrow()
  })
  it('guarda lo leído, respeta lo quitado y vuelve a leer solo lo que cambia', async () => {
    await saveDay('2026-12-28', 'Aguanté los tres asaltos sin parar.')
    await saveDay('2026-12-29', 'Conseguí dormir ocho horas.')
    expect((await roadmap()).unread).toHaveLength(2)
    const steps: number[] = []
    await readWins((await roadmap()).unread, answer([win]), (n) => steps.push(n))
    expect(steps).toEqual([2])
    expect((await roadmap()).unread).toEqual([])
    expect(await titles()).toEqual([['2026-12-28', 'Aguantó tres asaltos']])
    await hideWin((await roadmap()).shown[0])
    await saveDay('2026-12-28', 'Aguanté los tres asaltos sin parar. Y gané el torneo.')
    expect((await roadmap()).unread.map((e) => e.date)).toEqual(['2026-12-28'])
    expect(await titles()).toEqual([['2026-12-28', 'Y gané el torneo']])
    await readWins((await roadmap()).unread, answer([win]), () => {})
    expect(await titles()).toEqual([])
  })
  it('si falla a mitad, conserva las hojas ya leídas', async () => {
    await saveDay('2026-12-28', 'Aguanté los tres asaltos. '.repeat(400))
    await saveDay('2026-12-29', 'x'.repeat(9000))
    let n = 0
    const ask = async () => {
      if (n++) throw new Error('límite')
      return '[]'
    }
    await expect(readWins((await roadmap()).unread, ask, () => {})).rejects.toThrow('límite')
    expect((await roadmap()).unread).toHaveLength(1)
  })
  it('reparte en envíos sin perder ni una letra', () => {
    const big = { date: '2026-12-28', text: 'Una frase cualquiera. Otra más.\n'.repeat(100) }
    const sent = batches([{ date: '2026-12-27', text: 'corto' }, big, { date: '2026-12-29', text: 'z'.repeat(2500) }], 1000)
    expect(sent.every((b) => b.reduce((s, p) => s + p.text.length, 0) <= 1000)).toBe(true)
    expect(sent.flat().filter((p) => p.date === big.date).map((p) => p.text).join('')).toBe(big.text)
    expect(sent.flat().filter((p) => p.date === '2026-12-29').map((p) => p.text).join('')).toBe('z'.repeat(2500))
    expect(promptFor(sent[0])).toContain('<hoja fecha="2026-12-27">')
  })
  it('viajan en la copia, se borran con su día y vuelven al deshacer', async () => {
    await saveDay('2026-12-28', 'Aguanté los tres asaltos sin parar. Conseguí A.')
    await readWins((await roadmap()).unread, answer([win, { ...win, titulo: 'A', cita: 'Conseguí A' }]), () => {})
    await hideWin((await roadmap()).shown[1])
    const file = await (await toBackup(await allDays())).text()
    const removed = await deleteDay('2026-12-28')
    expect(await db.readings.count()).toBe(0)
    await undeleteDay(removed)
    expect(await titles()).toEqual([['2026-12-28', 'Aguantó tres asaltos']])
    await deleteDay('2026-12-28')
    const result = await applyRestore(await planRestore(parseBackup(file).days), new Map())
    const road = await roadmap()
    expect([road.shown.length, road.hidden.length, road.unread.length]).toEqual([1, 1, 0])
    await result.undo()
    expect([await db.entries.count(), await db.readings.count()]).toEqual([0, 0])
  })
})
