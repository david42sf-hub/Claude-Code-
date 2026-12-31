import { addDays, weekday } from './dates'
import { emptyWorkspace } from './defaults'
import { buildLedger, currentSession } from './ledger'
import { profitPerTrade, withdrawalPct } from './levels'
import { cents } from './money'
import { EXAMPLE_STEPS } from './propFirms'
import type { ISODate, PropAccount, PropFirms, PropMoney, PropMoneyKind, Workspace } from './types'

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
      const perTrade = profitPerTrade(level, workspace.settings)
      grossPnl += next() < 0.66 ? perTrade * (0.8 + next() * 0.25) : -perTrade * (0.7 + next() * 0.3)
    }
    grossPnl = Math.max(-targets.maxLoss, Math.round(grossPnl / 5) * 5)
    const planned = grossPnl > 0 ? (grossPnl * withdrawalPct(level)) / 100 : 0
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
  workspace.propFirms = demoPropFirms(today)
  return workspace
}

/** Fictitious firms and amounts, with dates counted back from today. */
function demoPropFirms(today: ISODate): PropFirms {
  const ago = (days: number) => addDays(today, -days)
  const account = (id: string, firm: string, size: number, rest: Partial<PropAccount>): PropAccount => ({
    id, firm, size, status: 'evaluation', startedOn: today, fundedOn: null, endedOn: null, result: 0,
    profitTarget: size * 0.06, maxLoss: size * 0.05, contracts: size / 50_000, unit: 'mini', note: '', ...rest,
  })
  const money = (days: number, accountId: string | null, kind: PropMoneyKind, amount: number, note = ''): PropMoney => ({
    id: `demo-money-${days}-${accountId}-${kind}`, date: ago(days), accountId, kind, amount, note,
  })
  return {
    accounts: [
      account('demo-a', 'Demo Firm A', 50_000, { status: 'failed', startedOn: ago(112), endedOn: ago(101), result: -2_500 }),
      account('demo-b', 'Demo Firm A', 50_000, { status: 'funded', startedOn: ago(98), fundedOn: ago(84), result: 1_900 }),
      account('demo-c', 'Demo Firm B', 100_000, { status: 'funded', startedOn: ago(70), fundedOn: ago(45), result: 3_250 }),
      account('demo-d', 'Demo Firm B', 100_000, { startedOn: ago(12), result: 2_400 }),
    ],
    money: [
      money(112, 'demo-a', 'evaluation', 165),
      money(98, 'demo-b', 'evaluation', 165),
      money(84, 'demo-b', 'activation', 130),
      money(70, 'demo-c', 'evaluation', 290),
      money(60, null, 'other', 45, 'Platform data'),
      money(52, 'demo-b', 'payout', 1_200),
      money(24, 'demo-c', 'payout', 1_850),
      money(12, 'demo-d', 'evaluation', 290),
      money(6, 'demo-b', 'payout', 1_400),
    ],
    steps: EXAMPLE_STEPS.map((step, index) => ({ ...step, id: `demo-step-${index}` })),
  }
}
