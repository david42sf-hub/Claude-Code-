/** Lee de un TTF qué caracteres sabe dibujar (tabla cmap, formatos 4 y 12). */
export function readCoverage(font: ArrayBuffer): (codePoint: number) => boolean {
  const v = new DataView(font)
  let cmap = 0
  for (let i = 0; i < v.getUint16(4); i++) {
    const rec = 12 + i * 16
    if (v.getUint32(rec) === 0x636d6170) cmap = v.getUint32(rec + 8)
  }
  if (!cmap) throw new Error('Fuente sin tabla cmap')

  const covered = new Set<number>()
  for (let i = 0; i < v.getUint16(cmap + 2); i++) {
    const t = cmap + v.getUint32(cmap + 4 + i * 8 + 4)
    const format = v.getUint16(t)
    if (format === 12) {
      for (let g = 0; g < v.getUint32(t + 12); g++) {
        const at = t + 16 + g * 12
        const glyph = v.getUint32(at + 8)
        for (let c = v.getUint32(at), first = c; c <= v.getUint32(at + 4); c++) if (glyph + c - first) covered.add(c)
      }
    } else if (format === 4) {
      const size = v.getUint16(t + 6)
      const ends = t + 14
      const starts = ends + size + 2
      const deltas = starts + size
      const offsets = deltas + size
      for (let s = 0; s < size; s += 2) {
        const end = v.getUint16(ends + s)
        const start = v.getUint16(starts + s)
        const delta = v.getUint16(deltas + s)
        const offset = v.getUint16(offsets + s)
        for (let c = start; c <= end && c !== 0xffff; c++) {
          const raw = offset === 0 ? c : v.getUint16(offsets + s + offset + (c - start) * 2)
          if (raw !== 0 && ((raw + delta) & 0xffff) !== 0) covered.add(c)
        }
      }
    }
  }
  return (cp) => covered.has(cp)
}
