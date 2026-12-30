export interface Scale {
  domain: [number, number]
  ticks: number[]
}

/** Axis with round steps (1, 2, 2.5 or 5 × 10ⁿ) that covers every value. */
export function niceScale(low: number, high: number, targetTicks = 5): Scale {
  const span = high - low || Math.max(1, Math.abs(high) * 0.1)
  const rough = span / (targetTicks - 1)
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5].find((factor) => factor * magnitude >= rough) ?? 10) * magnitude
  const first = Math.floor(low / step)
  const last = Math.max(first + 1, Math.ceil(high / step))
  const ticks = Array.from({ length: last - first + 1 }, (_, index) =>
    Number(((first + index) * step).toPrecision(12)),
  )
  return { domain: [ticks[0]!, ticks.at(-1)!], ticks }
}
