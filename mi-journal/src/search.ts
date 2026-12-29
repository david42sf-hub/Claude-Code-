import type { Entry } from './db'

/** Minúsculas y sin tildes, pero la ñ sigue siendo ñ. Conserva la longitud para poder resaltar. */
export function fold(text: string): string {
  return text
    .replace(/[^\x00-\x7f]/g, (c) => {
      if (c === 'ñ' || c === 'Ñ') return 'ñ'
      const base = c.normalize('NFD')[0]
      const low = base.toLowerCase()
      return low.length === 1 ? low : c
    })
    .replace(/[A-Z]+/g, (s) => s.toLowerCase())
}

export const termsOf = (query: string) => [...new Set(fold(query.normalize('NFC')).split(/\s+/).filter(Boolean))]

export interface Piece {
  text: string
  hit: boolean
}

/** Parte el texto en trozos, marcando los que coinciden con algún término. */
export function pieces(text: string, terms: string[]): Piece[] {
  const folded = fold(text)
  const out: Piece[] = []
  let at = 0
  while (at < text.length) {
    let start = -1
    let end = -1
    for (const t of terms) {
      const i = folded.indexOf(t, at)
      if (i >= 0 && (start < 0 || i < start || (i === start && i + t.length > end))) {
        start = i
        end = i + t.length
      }
    }
    if (start < 0) break
    if (start > at) out.push({ text: text.slice(at, start), hit: false })
    out.push({ text: text.slice(start, end), hit: true })
    at = end
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false })
  return out
}

export interface Result {
  date: string
  snippet: Piece[]
}

/** Días que contienen todas las palabras buscadas, del más reciente al más antiguo. */
export function search(days: Entry[], query: string): Result[] {
  const terms = termsOf(query)
  if (terms.length === 0) return []
  const found: Result[] = []
  for (const day of days) {
    const text = day.text.normalize('NFC')
    const folded = fold(text)
    if (!terms.every((t) => folded.includes(t))) continue
    const first = Math.min(...terms.map((t) => folded.indexOf(t)))
    let from = Math.max(0, first - 40)
    if (from > 0) from = text.indexOf(' ', from) + 1 || from
    if (from > first) from = first
    const cut = text.slice(from, from + 160).replace(/\s/g, ' ')
    const snippet = pieces(cut, terms)
    if (from > 0) snippet.unshift({ text: '… ', hit: false })
    if (from + 160 < text.length) snippet.push({ text: '…', hit: false })
    found.push({ date: day.date, snippet })
  }
  return found.sort((a, b) => (a.date < b.date ? 1 : -1))
}
