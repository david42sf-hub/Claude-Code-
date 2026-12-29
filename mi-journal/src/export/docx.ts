import { AlignmentType, Document, Footer, HeadingLevel, ImageRun, Packer, PageNumber, Paragraph, TextRun } from 'docx'
import type { FullDay } from '.'
import { longDate } from '../dates'
import { printable } from './clean'

const FONT = 'Georgia'

export async function toDocx(days: FullDay[]): Promise<Uint8Array> {
  const children = days.flatMap((day, i) => [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      keepNext: true,
      spacing: { before: i === 0 ? 0 : 640, after: 200 },
      children: [new TextRun(longDate(day.date))],
    }),
    ...printable(day.text)
      .split('\n')
      .map((line) => new Paragraph({ children: [new TextRun(line)] })),
    ...day.photos.map((p) => {
      const scale = Math.min(1, 600 / p.width, 700 / p.height)
      return new Paragraph({
        spacing: { before: 200, line: 240 },
        children: [
          new ImageRun({
            type: 'jpg',
            data: p.bytes,
            transformation: { width: Math.round(p.width * scale), height: Math.round(p.height * scale) },
          }),
        ],
      })
    }),
  ])
  const doc = new Document({
    title: 'Mi journal',
    creator: 'Mi journal',
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 23, language: { value: 'es-ES' } },
          paragraph: { spacing: { line: 324 } },
        },
        heading1: { run: { font: FONT, size: 34, bold: true, color: '5C1A36' } },
      },
    },
    sections: [
      {
        properties: {},
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '7A6570' })],
              }),
            ],
          }),
        },
        children,
      },
    ],
  })
  return new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer())
}
