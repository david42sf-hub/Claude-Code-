/** $1,200 · $1,200.50 · -$300. Cents appear only when there are any. */
export function usd(value: number): string {
  const digits = Number.isInteger(value) ? 0 : 2
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    // `|| 0` turns -0 into 0, so an absent loss never reads as "-$0".
  }).format(value || 0)
}

/** Whole dollars, for projections where cents would suggest false precision. */
export const usdRound = (value: number) => usd(Math.round(value))

export function signedUsd(value: number): string {
  return value > 0 ? `+${usd(value)}` : usd(value)
}

/** Compact axis label: $0, $500, $20K, $1.2M. */
export function axisUsd(value: number): string {
  if (Math.abs(value) < 10_000) return usd(value)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(value)
}

export function percent(value: number, digits = 1): string {
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value)}%`
}

export function plural(count: number, noun: string): string {
  return `${count.toLocaleString('en-US')} ${noun}${count === 1 ? '' : 's'}`
}
