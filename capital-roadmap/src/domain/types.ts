/** Calendar date as YYYY-MM-DD, in the trader's local calendar. Never a timestamp. */
export type ISODate = string

export type ContractUnit = 'mini' | 'micro'

export interface LevelConfig {
  id: number
  /** Account balance that unlocks the level. */
  threshold: number
  tradesPerDay: number
  /** Contracts per trade, of the kind in `unit`. Named before micros existed; saved data uses it. */
  minis: number
  unit: ContractUnit
  /** 0–100: share of each gain that stays in the account. The rest is withdrawn. */
  reinvestPct: number
}

/** What the trader can change in the compound table. */
export interface CompoundSettings {
  startBalance: number
  /** The table's first trading day is this date, or the next open one. */
  startDate: ISODate
  /** Return of every trading day, as % of the balance. */
  dailyPct: number
  /** Share of each day's earnings kept in the account; the rest is cashed out. */
  reinvestPct: number
}

/** Where the plan line restarts: that day, with that balance. */
export interface PlanStart {
  date: ISODate
  balance: number
}

export interface Settings {
  /** Results and adjustments before this date are kept but not counted; null counts everything. */
  startDate: ISODate | null
  /** Balance on the start date, or before the first record when there is none. */
  startingBalance: number
  /** The plan that results are measured against; null counts it from the first day. */
  planStart: PlanStart | null
  profitPerTradePerMini: number
  /** Maximum daily loss = gross profit target × this, whatever the level reinvests. */
  maxLossTargets: number
  tradingDaysPerWeek: number
  tradingDaysPerMonth: number
  tradingDaysPerYear: number
  levels: LevelConfig[]
  /** Final milestone. Has no level of its own: the last level stays in force. */
  finalGoal: number
  /** A reference only: it never changes targets, levels or limits. */
  compound: CompoundSettings
}

/**
 * What the trader records. Reinvestment, closing balance and level are always
 * derived from these fields, so they can never disagree or be counted twice.
 */
export interface DailyRecord {
  id: string
  date: ISODate
  /** Realized result of the day before withdrawals; negative on losing days. */
  grossPnl: number
  withdrawal: number
  note: string
}

/** Deposit or correction. Moves the balance but is never profit, loss or withdrawal. */
export interface BalanceAdjustment {
  id: string
  date: ISODate
  amount: number
  note: string
}

/** Manual level choice from a date onward; `null` returns to automatic. */
export interface LevelOverride {
  from: ISODate
  levelId: number | null
}

export type PropStatus = 'evaluation' | 'funded' | 'failed' | 'closed'

/** An account at a prop firm. Its size and result belong to the firm, never to the trader's balance. */
export interface PropAccount {
  id: string
  firm: string
  size: number
  status: PropStatus
  startedOn: ISODate
  /** The day it became funded, kept if it is lost later. */
  fundedOn: ISODate | null
  /** The day it failed or was closed. */
  endedOn: ISODate | null
  /** Result on the account so far, as the firm shows it. */
  result: number
  profitTarget: number | null
  maxLoss: number | null
  /** Contracts per trade, of the kind in `unit`. */
  contracts: number | null
  unit: ContractUnit
  note: string
}

export type PropMoneyKind = 'evaluation' | 'activation' | 'reset' | 'subscription' | 'other' | 'payout'

/** Real money: what the trader paid, or a payout received. The amount is always positive. */
export interface PropMoney {
  id: string
  date: ISODate
  /** null for costs that belong to no single account. */
  accountId: string | null
  kind: PropMoneyKind
  amount: number
  note: string
}

export type PropMetric = 'funded' | 'capital' | 'collected' | 'net' | 'manual'

/** One step of the trader's own prop firm roadmap, in the order they set. */
export interface PropStep {
  id: string
  title: string
  metric: PropMetric
  /** Accounts or dollars; unused for manual steps. */
  target: number
  dueOn: ISODate | null
  /** Manual steps only. */
  doneOn: ISODate | null
}

export interface PropFirms {
  accounts: PropAccount[]
  money: PropMoney[]
  steps: PropStep[]
}

export interface Workspace {
  settings: Settings
  records: DailyRecord[]
  adjustments: BalanceAdjustment[]
  levelOverrides: LevelOverride[]
  /** Separate from the account: nothing here moves its balance, levels or targets. */
  propFirms: PropFirms
}

export interface DayTargets {
  grossProfit: number
  withdrawal: number
  reinvestment: number
  /** Positive magnitude of the risk ceiling. */
  maxLoss: number
}
