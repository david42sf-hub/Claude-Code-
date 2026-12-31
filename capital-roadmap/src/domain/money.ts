/** Rounds to cents, keeping floating-point noise out of accumulated balances. */
export function cents(value: number): number {
  const rounded = Math.round((value + Math.sign(value) * 1e-9) * 100) / 100
  return rounded === 0 ? 0 : rounded
}

export function sum(values: readonly number[]): number {
  return cents(values.reduce((total, value) => total + value, 0))
}

/** Percentage of `part` over `whole`; 0 when there is nothing to compare against. */
export function percentOf(part: number, whole: number): number {
  return whole === 0 ? 0 : (part / whole) * 100
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Parses what a person or spreadsheet writes: "1200", "$1,200.50", "-$300", "(300)".
 * Returns null for anything ambiguous, such as "1.200,50".
 */
export function parseMoney(input: string): number | null {
  let text = input.trim().replace(/\u2212/g, '-').replace(/\s/g, '')
  if (!text) return null
  let sign = 1
  const wrapped = /^\((.+)\)$/.exec(text)
  if (wrapped) {
    sign = -1
    text = wrapped[1]!
  }
  const match = /^([+-]?)\$?([+-]?)(\d+|\d{1,3}(?:,\d{3})+)?(\.\d+)?$/.exec(text)
  if (!match || (!match[3] && !match[4]) || (match[1] && match[2])) return null
  if (match[1] === '-' || match[2] === '-') sign *= -1
  const value = Number(`${(match[3] ?? '0').replace(/,/g, '')}${match[4] ?? ''}`)
  return Number.isFinite(value) ? cents(sign * value) : null
}
