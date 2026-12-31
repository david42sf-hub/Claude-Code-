import { describe, expect, it } from 'vitest'
import { buildLedger } from '../src/domain/ledger'
import { buildReport } from '../src/domain/report'
import type { Workspace } from '../src/domain/types'
import { changeOf, shareOf, signedPercent } from '../src/lib/format'
import { printable, renderReport } from '../src/lib/reportPdf'
import { record, weekdays, withRecords } from './helpers'

const report = (workspace: Workspace, today: string, isDemo = false) =>
  buildReport(workspace, buildLedger(workspace), today, isDemo)
const section = (result: ReturnType<typeof report>, title: string) =>
  result.sections.find((item) => item.title.startsWith(title))!

describe('percentages', () => {
  it('compares amounts and never divides by an empty balance', () => {
    expect(shareOf(1_200, 20_000)).toBe('6%')
    expect(shareOf(-0, 20_000)).toBe('0%')
    expect(changeOf(3_052, 20_000)).toBe('+15.3%')
    expect(changeOf(-600, 20_000)).toBe('-3%')
    expect(changeOf(-5, 30_000)).toBe('0%')
    expect(changeOf(5, 30_000)).toBe('0%')
    expect(changeOf(100, 0)).toBe('—')
    expect(signedPercent(0)).toBe('0%')
  })
})

describe('printable report', () => {
  const dates = weekdays('2026-03-02', 40)
  const workspace: Workspace = {
    ...withRecords(...dates.map((d, i) => (i % 5 === 4 ? record(d, -300) : record(d, 1_200, 600)))),
    adjustments: [{ id: 'a', date: dates[3]!, amount: 500, note: 'Deposit' }],
    levelOverrides: [{ from: dates[2]!, levelId: 1 }],
  }

  it('lists every recorded day with its percentage, oldest first', () => {
    const rows = section(report(workspace, dates.at(-1)!), 'Daily results').tables[0]!.rows
    expect(rows).toHaveLength(40)
    expect(rows[0]!.slice(0, 6)).toEqual(['Mar 2, 2026', '1', '$1,200', '-$1,200', '+$1,200', '+6%'])
  })
  it('lists the target and loss limit of every trading day ahead', () => {
    // 20,000 + 32 × 600 − 8 × 300 + 500 deposited = 37,300
    const { rows } = section(report(workspace, dates.at(-1)!), 'Target and max loss').tables[0]!
    expect(rows[0]!.slice(0, 8)).toEqual(['Mon, Apr 27, 2026', '1', '3', '1 mini', '$1,200', '3.2%', '-$1,200', '-3.2%'])
    expect(rows.length).toBeGreaterThan(20)
  })
  it('includes dates, adjustments, manual levels and the whole compound table', () => {
    const result = report(workspace, dates.at(-1)!)
    const roadmap = section(result, 'Capital roadmap').tables[0]!.rows
    expect(roadmap.map((row) => row[0])).toEqual(['$20,000', '$30,000', '$40,000', '$50,000', '$80,000'])
    expect(roadmap.at(-1)![4]).toMatch(/\d{4}$/)
    expect(section(result, 'Settings').tables.map((table) => table.title)).toEqual([
      'Projection',
      'Settings',
      'Balance adjustments',
      'Level choices made by hand',
    ])
    const compound = section(result, 'Compound').tables
    expect(compound.map((table) => table.rows.length)).toEqual([8, 215, 12, 52, 249])
    expect(compound[1]!.rows[0]!.slice(0, 4)).toEqual(['$30,000', '+50%', '22', 'Feb 3, 2027'])
    expect(compound[4]!.rows[0]).toEqual(
      ['Jan 4, 2027', '1', '$400', '2%', '$380', '$20', '$380', '$20,380', '+1.9%'],
    )
  })
  it('keeps every row as wide as its header', () => {
    for (const { tables } of report(workspace, dates.at(-1)!).sections)
      for (const { head, rows } of tables)
        for (const row of rows) expect(row).toHaveLength(head?.length ?? 2)
  })
  it('creates a PDF, also for an empty account', async () => {
    for (const data of [workspace, withRecords()]) {
      const pdf = renderReport(report(data, dates.at(-1)!))
      expect(pdf.type).toBe('application/pdf')
      expect(await pdf.slice(0, 5).text()).toBe('%PDF-')
    }
  })
  it('replaces characters the PDF font lacks', () => {
    expect(printable('Día “bueno” – 100€ 🚀')).toBe('Día "bueno" - 100? ?')
  })
})
