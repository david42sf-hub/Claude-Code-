export const COMPOUND_STEPS = [1_000, 5_000, 10_000, 100_000] as const
export type CompoundStep = (typeof COMPOUND_STEPS)[number]

const KEY = 'trading-capital-roadmap:compound-step'

/** A convenience of this browser only: storage may be missing, and $10,000 is the default. */
export function savedStep(): CompoundStep {
  try {
    const saved = Number(localStorage.getItem(KEY))
    return COMPOUND_STEPS.find((step) => step === saved) ?? 10_000
  } catch {
    return 10_000
  }
}

export function saveStep(step: CompoundStep) {
  try {
    localStorage.setItem(KEY, String(step))
  } catch {
    // The choice still holds until the page is closed.
  }
}
