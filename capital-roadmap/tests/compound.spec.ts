import { describe, expect, it } from 'vitest'
import { COMPOUND_2027, compoundDays, compoundTotals, groupCompound } from '../src/domain/compound'
import { cents, parseMoney } from '../src/domain/money'
/** The table the trader supplied, untouched. */
import file from './fixtures/compound-2027.csv?raw'

const table = file
  .split(/\r?\n/)
  .map((line) => [...line.matchAll(/("[^"]*"|[^,]*),/g)].map((cell) => cell[1]!.replace(/"/g, '')))
const section = (header: string) => {
  const from = table.findIndex((row) => row[0] === header)
  const rows = table.slice(from + 1)
  return rows.slice(0, rows.findIndex((row) => row[0] === 'Total') + 1)
}
const money = (cell: string | undefined) => parseMoney(cell!)!
const days = compoundDays(COMPOUND_2027)

describe('compound plan', () => {
  it('reproduces every day of the source table to the cent', () => {
    const source = section('Day').filter((row) => /^[1-9]\d*$/.test(row[0]!))
    expect(source).toHaveLength(249)
    const label = (iso: string) =>
      new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'long', year: 'numeric' })
        .replace(/ (\w{3})\w* /, ' $1 ')
    expect(
      days.map((d) => [
        d.day,
        label(d.date),
        cents(d.earnings),
        cents(d.reinvested),
        d.accumulated,
        d.cashOut,
        d.balance,
      ]),
    ).toEqual(
      source.map((r) => [Number(r[0]), r[1], ...[4, 5, 6, 7, 8].map((column) => money(r[column]))]),
    )
  })
  it.each([
    ['week', 'Week end', 52],
    ['month', 'Month', 12],
  ] as const)('reproduces each %s', (by, header, count) => {
    const source = section(header).filter((row) => row[0] !== 'Total' && money(row[3]) > 0)
    expect(source).toHaveLength(count)
    expect(
      groupCompound(days, by).map((r) => [r.earnings, r.reinvested, r.accumulated, r.cashOut, r.balance]),
    ).toEqual(source.map((r) => [3, 4, 5, 6, 7].map((column) => money(r[column]))))
  })
  it('matches the source totals', () => {
    const total = section('Day').at(-1)!
    expect(compoundTotals(days)).toEqual({
      earnings: money(total[4]),
      reinvested: money(total[5]),
      cashOut: money(total[7]),
    })
    expect(days.at(-1)!.balance).toBe(money(total[8]))
  })
})
