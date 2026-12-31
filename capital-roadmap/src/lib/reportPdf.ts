import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import type { Report } from '../domain/report'

const MARGIN = 42
const INK = 20
const GRAY = 100

/** The built-in PDF font covers Western European text only. */
export const printable = (text: string) =>
  text
    .normalize('NFC')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[^\n\x20-\x7e\xa0-\xff]+/g, '?')

/** Letter pages in black on white, so they print cleanly and cost little ink. */
export function renderReport(report: Report): Blob {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  const width = doc.internal.pageSize.getWidth()
  const height = doc.internal.pageSize.getHeight()
  const bottom = height - MARGIN - 14
  let y = MARGIN + 14

  const write = (text: string, size: number, { bold = false, gray = false, gap = 6 } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(gray ? GRAY : INK)
    for (const line of doc.splitTextToSize(printable(text), width - MARGIN * 2) as string[]) {
      doc.text(line, MARGIN, y)
      y += size * 1.3
    }
    y += gap
  }
  /** Starts a page unless a heading and a few rows still fit. */
  const reserve = (space: number) => {
    if (y + space <= bottom) return
    doc.addPage()
    y = MARGIN + 14
  }

  write(report.title, 20, { bold: true, gap: 0 })
  write(`Full report, ${report.date}`, 10, { gray: true, gap: 8 })
  if (report.isDemo) write('DEMO DATA. Every account figure here is fictitious.', 11, { bold: true, gap: 16 })

  report.sections.forEach((section, index) => {
    if (section.newPage) reserve(Infinity)
    else reserve(120)
    if (index > 0 && y > MARGIN + 14) y += 14
    write(section.title, 14, { bold: true, gap: section.intro ? 0 : 2 })
    if (section.intro) write(section.intro, 9, { gray: true, gap: 4 })
    for (const table of section.tables) {
      reserve(70)
      if (table.title) write(table.title, 10.5, { bold: true, gap: -4 })
      const pairs = !table.head
      const text = new Set([0, ...(table.text ?? [])])
      const columns = table.head?.length ?? 2
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: height - bottom },
        head: table.head && [table.head.map(printable)],
        body: table.rows.map((row) => row.map(printable)),
        theme: 'plain',
        rowPageBreak: 'avoid',
        styles: {
          font: 'helvetica',
          fontSize: columns > 8 ? 7.5 : 8.5,
          textColor: INK,
          cellPadding: { top: 3, bottom: 3, left: 3, right: 3 },
          lineColor: 215,
          lineWidth: { bottom: 0.5 },
        },
        headStyles: { fontStyle: 'bold', lineColor: 90, lineWidth: { bottom: 1 }, valign: 'bottom' },
        columnStyles: Object.fromEntries(
          Array.from({ length: columns }, (_, column) => [
            column,
            { halign: text.has(column) ? ('left' as const) : ('right' as const) },
          ]),
        ),
        didParseCell: ({ section: part, column, cell }) => {
          // Room between a right-aligned number and the text column after it.
          if (column.index > 0 && text.has(column.index))
            cell.styles.cellPadding = { top: 3, bottom: 3, left: 12, right: 3 }
          if (part === 'head') cell.styles.halign = text.has(column.index) ? 'left' : 'right'
          if (pairs && column.index === 1) cell.styles.fontStyle = 'bold'
        },
      })
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20
    }
  })

  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page).setFont('helvetica', 'normal').setFontSize(8).setTextColor(GRAY)
    doc.text(
      `${report.title}, ${report.date}${report.isDemo ? ', DEMO DATA' : ''}`,
      MARGIN,
      height - MARGIN + 8,
    )
    doc.text(`Page ${page} of ${pages}`, width - MARGIN, height - MARGIN + 8, { align: 'right' })
  }
  doc.setProperties({ title: `${report.title}, ${report.date}` })
  return doc.output('blob')
}
