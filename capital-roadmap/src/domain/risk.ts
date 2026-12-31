import { cents, percentOf } from './money'

export type RiskState = 'clear' | 'normal' | 'warning' | 'critical' | 'breached'

export interface RiskStatus {
  /** Positive magnitude of the ceiling. */
  limit: number
  /** Realized loss of the day; 0 when the day is flat or positive. */
  loss: number
  remaining: number
  consumedPct: number
  excess: number
  state: RiskState
}

export const RISK_WARNING_PCT = 75
export const RISK_CRITICAL_PCT = 90

/**
 * Measures the day's realized result against its loss ceiling. Only a net loss
 * consumes capacity, and a profit never raises the ceiling.
 */
export function riskStatus(realizedPnl: number, limit: number): RiskStatus {
  const loss = cents(Math.max(0, -realizedPnl))
  const consumedPct = limit > 0 ? percentOf(loss, limit) : loss > 0 ? 100 : 0
  let state: RiskState = 'clear'
  if (loss > 0) {
    if (loss >= limit) state = 'breached'
    else if (consumedPct >= RISK_CRITICAL_PCT) state = 'critical'
    else if (consumedPct >= RISK_WARNING_PCT) state = 'warning'
    else state = 'normal'
  }
  return {
    limit,
    loss,
    remaining: cents(Math.max(0, limit - loss)),
    consumedPct,
    excess: cents(Math.max(0, loss - limit)),
    state,
  }
}
