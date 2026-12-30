import { addDays, weekday } from './dates'
import { emptyWorkspace } from './defaults'
import { buildLedger, currentSession } from './ledger'
import { cents } from './money'
import type { ISODate, Workspace } from './types'

/** Small deterministic generator, so the demo looks the same every time. */
function random(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

export const DEMO_TRADING_DAYS = 84

/** Fictitious results that follow the real level rules, ending today. */
export function createDemoWorkspace(today: ISODate): Workspace {
  const dates: ISODate[] = []
  for (let date = today; dates.length < DEMO_TRADING_DAYS; date = addDays(date, -1)) {
    const day = weekday(date)
    if (day !== 0 && day !== 6) dates.unshift(date)
  }
  const next = random(20_000)
  const workspace = emptyWorkspace()
  for (const date of dates) {
    const { level, targets } = currentSession(buildLedger(workspace), date)
    let grossPnl = 0
    for (let trade = 0; trade < level.tradesPerDay; trade++) {
      const perTrade = workspace.settings.profitPerTradePerMini * level.minis
      grossPnl += next() < 0.66 ? perTrade * (0.8 + next() * 0.25) : -perTrade * (0.7 + next() * 0.3)
    }
    grossPnl = Math.max(-targets.maxLoss, Math.round(grossPnl / 5) * 5)
    const planned = grossPnl > 0 ? (grossPnl * workspace.settings.withdrawalPct) / 100 : 0
    // Some days withdraw a little less than planned, as real accounts do.
    const withdrawal = next() < 0.15 ? Math.floor((planned * 0.6) / 50) * 50 : planned
    workspace.records.push({
      id: `demo-${date}`,
      date,
      grossPnl,
      withdrawal: cents(withdrawal),
      note: '',
    })
  }
  return workspace
}
