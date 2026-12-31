import { strToU8, zipSync, type Zippable } from 'fflate'
import { toBackup } from '../backup'
import { photosOf, type Day, type Entry, type Photo } from '../db'
import { firstDay, kindOf, lastDay, longDate, type DayKey, type SheetKey } from '../dates'

export const FORMATS = [
  { id: 'pdf', label: 'PDF', mime: 'application/pdf' },
  { id: 'docx', label: 'Word', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { id: 'txt', label: 'TXT', mime: 'text/plain;charset=utf-8' },
  { id: 'md', label: 'Markdown', mime: 'text/markdown;charset=utf-8' },
  { id: 'csv', label: 'CSV', mime: 'text/csv;charset=utf-8' },
  { id: 'json', label: 'JSON', mime: 'application/json' },
] as const
export type Format = (typeof FORMATS)[number]['id']

export type Selection =
  | { kind: 'dia'; date: SheetKey }
  | { kind: 'marcados'; dates: Set<DayKey> }
  | { kind: 'rango'; from: DayKey; to: DayKey }
  | { kind: 'mes'; month: string }
  | { kind: 'anio'; year: string }
  | { kind: 'todo' }

export function pick<T extends Entry>(days: T[], s: Selection): T[] {
  return days.filter(({ date }) => {
    switch (s.kind) {
      case 'dia': return date === s.date
      case 'marcados': return s.dates.has(date)
      case 'rango': return firstDay(date) >= s.from && lastDay(date) <= s.to
      case 'mes': return date.startsWith(s.month)
      case 'anio': return date.startsWith(s.year)
      case 'todo': return true
    }
  })
}

/** Nombre sin extensión: 'journal_2026-12-28', 'journal_2026-12-01_a_2026-12-28', 'journal_2026-12'… */
export function baseName(days: Entry[], s: Selection): string {
  const dated = days.filter((d) => kindOf(d.date) === 'dia')
  const first = (dated[0] ?? days[0])?.date
  const last = (dated.at(-1) ?? days.at(-1))?.date
  switch (s.kind) {
    case 'dia': return `journal_${kindOf(s.date) === 'dia' ? '' : 'hoja_'}${s.date}`
    case 'marcados': return days.length === 1 ? `journal_${first}` : `journal_${days.length}-dias_${first}_a_${last}`
    case 'rango': return s.from === s.to ? `journal_${s.from}` : `journal_${s.from}_a_${s.to}`
    case 'mes': return `journal_${s.month}`
    case 'anio': return `journal_${s.year}`
    case 'todo': return first === last ? `journal_completo_${first}` : `journal_completo_${first}_a_${last}`
  }
}

/** Un día listo para convertir, con sus fotos cargadas. */
export interface FullDay extends Entry {
  photos: Photo[]
}

/** Formatos que son solo texto: sus fotos únicamente pueden ir aparte, dentro del ZIP. */
export const isPlain = (format: Format) => format === 'txt' || format === 'md' || format === 'csv'

export const photoName = (p: Photo, n: number) => `fotos/journal_${p.date}_${n + 1}.jpg`

export const fileName = (base: string, format: Format, zip: boolean) => (zip ? `${base}_${format}.zip` : `${base}.${format}`)

export function toTxt(days: Entry[]): string {
  return days.map((d) => `${longDate(d.date)}\n${'='.repeat(longDate(d.date).length)}\n\n${d.text.trimEnd()}\n`).join('\n\n')
}

/** Dos espacios al final de línea: así Markdown respeta los saltos simples tal como se escribieron. */
export function toMd(days: (Entry & { photos?: Photo[] })[]): string {
  const body = (t: string) => t.trimEnd().replace(/([^\s])[ \t]*\n(?=[^\n])/g, '$1  \n')
  const images = (photos: Photo[] = []) => photos.map((p, n) => `\n![Foto ${n + 1}](${photoName(p, n)})\n`).join('')
  return days.map((d) => `# ${longDate(d.date)}\n\n${body(d.text)}\n${images(d.photos)}`).join('\n')
}

/** Con marca BOM para que Excel lea bien las tildes y la ñ. */
export function toCsv(days: Entry[]): string {
  const cell = (v: string) => `"${v.replace(/"/g, '""')}"`
  const rows = days.map((d) => [d.date, longDate(d.date), d.text].map(cell).join(','))
  return '\uFEFF' + ['"fecha","titulo","texto"', ...rows].join('\r\n') + '\r\n'
}

/** Un conversor convierte unos días en un archivo; PDF y Word solo se cargan cuando hacen falta. */
async function converter(format: Format, onMissing: (chars: string[]) => void): Promise<(days: FullDay[]) => Promise<Uint8Array>> {
  switch (format) {
    case 'pdf': {
      const { createPdfMaker } = await import('./pdf')
      return createPdfMaker(onMissing)
    }
    case 'docx': return (await import('./docx')).toDocx
    case 'txt': return async (d) => strToU8(toTxt(d))
    case 'md': return async (d) => strToU8(toMd(d))
    case 'csv': return async (d) => strToU8(toCsv(d))
    case 'json':
      return async (d) =>
        new Uint8Array(await (await toBackup(d.map((x) => ({ ...x, photoCount: x.photos.length })))).arrayBuffer())
  }
}

export interface Exported {
  name: string
  blob: Blob
  /** Símbolos que ninguna fuente del PDF sabe dibujar y salieron como □. */
  missing: string[]
}

export async function exportDays(
  days: Day[],
  base: string,
  format: Format,
  zip: boolean,
  onProgress: (done: number) => void = () => {},
): Promise<Exported> {
  const missing = new Set<string>()
  const convert = await converter(format, (chars) => chars.forEach((c) => missing.add(c)))
  const name = fileName(base, format, zip)
  const full = async (d: Day): Promise<FullDay> => ({ ...d, photos: d.photoCount ? await photosOf(d.date) : [] })
  if (!zip) {
    const ready: FullDay[] = []
    for (const d of days) ready.push(isPlain(format) ? { ...d, photos: [] } : await full(d))
    const bytes = await convert(ready)
    const mime = FORMATS.find((f) => f.id === format)!.mime
    return { name, blob: new Blob([bytes as BlobPart], { type: mime }), missing: [...missing] }
  }
  const files: Zippable = {}
  let lastPaint = performance.now()
  for (const [i, day] of days.entries()) {
    const ready = await full(day)
    files[`journal_${day.date}.${format}`] = [await convert([ready]), { level: format === 'pdf' || format === 'docx' ? 0 : 6 }]
    if (isPlain(format)) ready.photos.forEach((p, n) => (files[photoName(p, n)] = [p.bytes, { level: 0 }]))
    if (performance.now() - lastPaint > 100) {
      onProgress(i + 1)
      await new Promise((r) => setTimeout(r))
      lastPaint = performance.now()
    }
  }
  const packed = zipSync(files)
  return { name, blob: new Blob([packed as BlobPart], { type: 'application/zip' }), missing: [...missing] }
}
