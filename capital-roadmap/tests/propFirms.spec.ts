import { describe, expect, it } from 'vitest'
import { parseBackup, serializeBackup } from '../src/data/backup'
import { createDemoWorkspace } from '../src/domain/demo'
import { emptyWorkspace } from '../src/domain/defaults'
import { buildLedger } from '../src/domain/ledger'
import {
  accountNames,
  emptyPropFirms,
  firmTotals,
  propActivity,
  propRoadmap,
  propSeries,
  propSummary,
} from '../src/domain/propFirms'
import { buildReport } from '../src/domain/report'
import type { PropAccount, PropFirms, PropMetric, PropMoney, PropStep, Workspace } from '../src/domain/types'
import { parseWorkspace, propAccountProblem, propStepProblem } from '../src/domain/validation'
import { record, withRecords } from './helpers'

const account = (id: string, rest: Partial<PropAccount> = {}): PropAccount => ({
  id, firm: 'Apex', size: 50_000, status: 'evaluation', startedOn: '2027-01-04', fundedOn: null, endedOn: null,
  result: 0, profitTarget: 3_000, maxLoss: 2_500, contracts: null, unit: 'mini', note: '', ...rest,
})
let count = 0
const money = (date: string, kind: PropMoney['kind'], amount: number, accountId: string | null = null): PropMoney => ({
  id: `m${count++}`, date, kind, amount, accountId, note: '',
})
const step = (metric: PropMetric, target: number, rest: Partial<PropStep> = {}): PropStep => ({
  id: `s-${metric}-${target}`, title: `${metric} ${target}`, metric, target, dueOn: null, doneOn: null, ...rest,
})

const book: PropFirms = {
  accounts: [
    account('a', { status: 'failed', fundedOn: '2027-01-15', endedOn: '2027-02-01' }),
    account('b', { status: 'funded', fundedOn: '2027-01-20', size: 100_000, firm: 'Topstep' }),
    account('c', { status: 'failed', endedOn: '2027-01-10' }),
    account('d', { startedOn: '2027-02-02' }),
  ],
  money: [
    money('2027-01-04', 'evaluation', 150, 'a'),
    money('2027-01-04', 'evaluation', 150, 'c'),
    money('2027-01-20', 'activation', 100, 'b'),
    money('2027-01-28', 'payout', 1_000, 'a'),
    money('2027-02-10', 'payout', 1_400, 'b'),
    money('2027-02-10', 'other', 50.5),
  ],
  steps: [],
}
const roadmap = (steps: PropStep[], today = '2027-02-12', from = book) => propRoadmap({ ...from, steps }, today)

describe('prop firm money', () => {
  it('counts only what was paid and collected, by day and by firm', () => {
    expect(propSummary(book)).toMatchObject({
      invested: 450.5, collected: 2_400, net: 1_949.5, payouts: 2, fundedCapital: 100_000, passed: 2, decided: 3,
    })
    expect(propSeries(book.money)).toEqual([
      { date: '2027-01-04', invested: 300, collected: 0, net: -300 },
      { date: '2027-01-20', invested: 400, collected: 0, net: -400 },
      { date: '2027-01-28', invested: 400, collected: 1_000, net: 600 },
      { date: '2027-02-10', invested: 450.5, collected: 2_400, net: 1_949.5 },
    ])
    expect(firmTotals(book)).toEqual([
      { firm: 'Apex', accounts: 3, funded: 0, invested: 300, collected: 1_000, net: 700 },
      { firm: 'Topstep', accounts: 1, funded: 1, invested: 100, collected: 1_400, net: 1_300 },
      { firm: 'General', accounts: 0, funded: 0, invested: 50.5, collected: 0, net: -50.5 },
    ])
  })
  it('never touches the trading account', () => {
    const plain = withRecords(record('2027-01-04', 1_200, 600))
    expect(buildLedger({ ...plain, propFirms: book })).toEqual(buildLedger(plain))
  })
  it('numbers repeated accounts and lists what happened, newest first', () => {
    expect(accountNames(book.accounts).get('c')).toBe('Apex 50K #2')
    expect(accountNames(book.accounts).get('b')).toBe('Topstep 100K')
    const events = propActivity(book)
    expect(events).toHaveLength(6 + 4 + 2 + 2)
    expect(events.slice(0, 4).map((event) => [event.date, event.type])).toEqual([
      ['2027-02-10', 'money'], ['2027-02-10', 'money'], ['2027-02-02', 'started'], ['2027-02-01', 'failed'],
    ])
    expect(events.at(-1)!.type).toBe('started')
  })
})

describe('prop firm roadmap', () => {
  it('dates each step the first day it was met and keeps it after a loss', () => {
    const result = roadmap([step('funded', 2), step('capital', 150_000), step('collected', 1_000), step('net', 1_000), step('funded', 3)])
    expect(result.map((item) => item.reachedOn)).toEqual(['2027-01-20', '2027-01-20', '2027-01-28', '2027-02-10', null])
    expect(result.map((item) => item.current)).toEqual([1, 100_000, 2_400, 1_949.5, 1])
    expect(result.map((item) => Math.round(item.pct))).toEqual([100, 100, 100, 100, 33])
  })
  it('estimates only money steps, from the average since the first payment', () => {
    // 40 days from Jan 4 to Feb 12, $2,400 collected: $60 a day.
    const [collected, funded] = roadmap([step('collected', 3_000), step('funded', 5)])
    expect(collected).toMatchObject({ estimate: '2027-02-22', reachedOn: null })
    expect(funded!.estimate).toBeNull()
    const early = { ...book, money: book.money.slice(0, 4) }
    expect(roadmap([step('collected', 3_000)], '2027-02-12', early)[0]!.estimate).toBeNull()
    const losing = { ...book, money: [...book.money, money('2027-02-11', 'reset', 5_000)] }
    expect(roadmap([step('net', 3_000)], '2027-02-12', losing)[0]).toMatchObject({ estimate: null, pct: 0 })
  })
  it('marks late steps and steps done by hand', () => {
    const [late, manual, early] = roadmap([
      step('funded', 5, { dueOn: '2027-02-01' }),
      step('manual', 0, { doneOn: '2027-01-09' }),
      step('funded', 1, { dueOn: '2027-01-15' }),
    ])
    expect(late!.isLate).toBe(true)
    expect(manual).toMatchObject({ pct: 100, reachedOn: '2027-01-09', isLate: false })
    expect(early!.isLate).toBe(false)
  })
})

describe('prop firm data', () => {
  const workspace: Workspace = { ...emptyWorkspace(), propFirms: { ...book, steps: [step('net', 5_000)] } }
  it('survives a backup, and older data opens without it', () => {
    expect(parseBackup(serializeBackup(workspace, false))).toMatchObject({ ok: true, value: { workspace } })
    const { propFirms: _, ...old } = workspace
    expect(parseWorkspace(old)).toMatchObject({ ok: true, value: { propFirms: emptyPropFirms() } })
    expect(parseWorkspace(createDemoWorkspace('2026-12-31')).ok).toBe(true)
  })
  it('rejects data that would break the totals', () => {
    const load = (patch: Record<string, unknown>) => parseWorkspace({ ...workspace, propFirms: { ...book, ...patch } }).ok
    expect(load({})).toBe(true)
    expect(load({ money: [money('2027-01-04', 'reset', -5)] })).toBe(false)
    expect(load({ money: [money('2027-01-04', 'reset', 5, 'gone')] })).toBe(false)
    expect(load({ accounts: 'x' })).toBe(false)
    expect(load({ accounts: [account('a'), account('a')], money: [] })).toBe(false)
    expect(parseWorkspace({ ...workspace, propFirms: null }).ok).toBe(false)
  })
  it.each([
    [{ firm: ' ' }, 'firm'],
    [{ size: Number.NaN }, 'size'],
    [{ status: 'funded' }, 'funded'],
    [{ status: 'failed' }, 'ended'],
    [{ status: 'closed', endedOn: '2027-01-01' }, 'end before'],
    [{ status: 'funded', fundedOn: '2027-01-01' }, 'before it started'],
    [{ maxLoss: Number.NaN }, 'maximum loss'],
  ] as [Partial<PropAccount>, string][])('explains what is wrong with %j', (patch, text) => {
    expect(propAccountProblem(account('x', patch))).toContain(text)
  })
  it('checks steps', () => {
    expect(propStepProblem(step('funded', 1.5))).toContain('whole number')
    expect(propStepProblem(step('net', Number.NaN))).toContain('above zero')
    expect(propStepProblem(step('manual', 0))).toBeNull()
  })
  it('prints the section only when it has data', () => {
    const report = (item: Workspace) => buildReport(item, buildLedger(item), '2027-02-12', false).sections
    const section = report(workspace).find((item) => item.title === 'Prop firms')!
    expect(section.tables.map((table) => table.title)).toEqual([undefined, 'Roadmap', 'Accounts', 'By firm', 'Costs and payouts'])
    expect(section.tables[4]!.rows).toHaveLength(6)
    expect(section.tables[0]!.rows).toContainEqual(['Net result', '+$1,949.50 (+432.7%)'])
    expect(report(emptyWorkspace()).some((item) => item.title === 'Prop firms')).toBe(false)
  })
})
