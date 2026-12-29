import regularUrl from '@expo-google-fonts/literata/400Regular/Literata_400Regular.ttf?url'
import boldUrl from '@expo-google-fonts/literata/600SemiBold/Literata_600SemiBold.ttf?url'
import emojiUrl from '@expo-google-fonts/noto-emoji/400Regular/NotoEmoji_400Regular.ttf?url'
import symbolsUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url'
import pdfMake from 'pdfmake/build/pdfmake'
import type { Content } from 'pdfmake/interfaces'
import { toBase64 } from '../bytes'
import type { FullDay } from '.'
import { longDate } from '../dates'
import { printable } from './clean'
import { readCoverage } from './cmap'

interface Face {
  name: string
  covers: (cp: number) => boolean
}
interface Run {
  text: string
  font?: string
}

const loaded = new Map<string, Promise<Face>>()
function loadFace(name: string, normal: string, bold = normal): Promise<Face> {
  let face = loaded.get(name)
  if (!face) {
    face = (async () => {
      const get = async (url: string) => {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`No se pudo cargar la fuente ${name}`)
        return res.arrayBuffer()
      }
      const [n, b] = await Promise.all([get(normal), normal === bold ? null : get(bold)])
      const vfs: Record<string, { data: string; encoding: 'base64' }> = {
        [`${name}.ttf`]: { data: toBase64(new Uint8Array(n)), encoding: 'base64' },
      }
      if (b) vfs[`${name}-Bold.ttf`] = { data: toBase64(new Uint8Array(b)), encoding: 'base64' }
      pdfMake.addVirtualFileSystem(vfs)
      pdfMake.addFonts({ [name]: { normal: `${name}.ttf`, bold: b ? `${name}-Bold.ttf` : `${name}.ttf` } })
      return { name, covers: readCoverage(n) }
    })()
    loaded.set(name, face)
    face.catch(() => loaded.delete(name))
  }
  return face
}

const graphemes = new Intl.Segmenter('es', { granularity: 'grapheme' })
/** Uniones y selectores de variación: no se dibujan, solo modifican al carácter vecino. */
const invisible = (cp: number) => cp === 0x200d || cp === 0x200b || cp === 0xfeff || (cp >= 0xfe00 && cp <= 0xfe0f)

const covers = (face: Face, g: string) => [...g].every((c) => invisible(c.codePointAt(0)!) || face.covers(c.codePointAt(0)!))

/** Reparte una línea entre las fuentes: Literata, y otra solo para lo que Literata no tiene. */
export function runsOf(line: string, main: Face, extra: Face[], missing: Set<string>): Run[] {
  const runs: Run[] = []
  const add = (text: string, font?: string) => {
    const last = runs.at(-1)
    if (last && last.font === font) last.text += text
    else runs.push({ text, font })
  }
  for (const { segment: g } of graphemes.segment(line)) {
    if (covers(main, g)) add([...g].filter((c) => !invisible(c.codePointAt(0)!)).join(''))
    else {
      const face = extra.find((f) => covers(f, g))
      if (face) add(g, face.name)
      else {
        missing.add(g)
        add('□', extra.at(-1)?.name)
      }
    }
  }
  return runs
}

const BODY = { fontSize: 11.5, lineHeight: 1.12 }
const KEEP = 34 // alto reservado bajo el título para que no quede solo al pie de una página

export async function createPdfMaker(onMissing: (chars: string[]) => void) {
  const main = await loadFace('Literata', regularUrl, boldUrl)
  let extra: Face[] = []

  return async (days: FullDay[]): Promise<Uint8Array> => {
    const texts = days.map((d) => printable(d.text.normalize('NFC')).replace(/\t/g, '    '))
    if (extra.length === 0 && texts.some((t) => [...t].some((c) => c !== '\n' && !main.covers(c.codePointAt(0)!)))) {
      extra = await Promise.all([loadFace('NotoEmoji', emojiUrl), loadFace('DejaVu', symbolsUrl)])
    }
    const missing = new Set<string>()

    const content: Content[] = days.flatMap((day, i) => {
      const lines = texts[i].split('\n')
      const title: Content = {
        unbreakable: true,
        stack: [
          { text: longDate(day.date), bold: true, fontSize: 17, color: '#5c1a36', margin: [0, i === 0 ? 0 : 30, 0, 8] },
          { text: '', margin: [0, 0, 0, KEEP] },
        ],
      }
      return [
        title,
        ...lines.map((line, n): Content => {
          const margin: [number, number, number, number] = [0, n === 0 ? -KEEP : 0, 0, 0]
          return { text: line === '' ? ' ' : runsOf(line, main, extra, missing), ...BODY, margin, preserveLeadingSpaces: true }
        }),
        ...day.photos.map(
          (p): Content => ({
            image: `data:image/jpeg;base64,${toBase64(p.bytes)}`,
            width: Math.min(455, p.width * 0.75, (560 * p.width) / p.height),
            margin: [0, 14, 0, 0],
          }),
        ),
      ]
    })

    const doc = pdfMake.createPdf({
      info: { title: days.length === 1 ? longDate(days[0].date) : 'Mi journal', creator: 'Mi journal' },
      language: 'es',
      pageSize: 'A4',
      pageMargins: [70, 70, 70, 70],
      defaultStyle: { font: 'Literata', color: '#2a1a22' },
      footer: (page) => ({ text: String(page), alignment: 'center', fontSize: 9, color: '#7a6570', margin: [0, 24, 0, 0] }),
      content,
    } as Parameters<typeof pdfMake.createPdf>[0])
    const bytes = new Uint8Array(await (await doc.getBlob()).arrayBuffer())
    if (missing.size) onMissing([...missing])
    return bytes
  }
}
