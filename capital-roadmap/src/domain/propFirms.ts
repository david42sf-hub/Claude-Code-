import { addDays, daysBetween } from './dates'
import { cents, clamp, percentOf, sum } from './money'
import type { ISODate, PropAccount, PropFirms, PropMetric, PropMoney, PropMoneyKind, PropStep } from './types'

export const emptyPropFirms = (): PropFirms => ({ accounts: [], money: [], steps: [] })

/** A starting point the trader can edit, never saved without asking for it. */
export const EXAMPLE_STEPS: Omit<PropStep, 'id'>[] = (
  [
    ['First funded account', 'funded', 1],
    ['First $1,000 collected', 'collected', 1_000],
    ['3 funded accounts at once', 'funded', 3],
    ['$10,000 net profit', 'net', 10_000],
    ['$500,000 of funded capital', 'capital', 500_000],
  ] as const
).map(([title, metric, target]) => ({ title, metric, target, dueOn: null, doneOn: null }))

export const KIND_LABEL: Record<PropMoneyKind, string> = {
  evaluation: 'Evaluation fee',
  activation: 'Activation fee',
  reset: 'Reset',
  subscription: 'Monthly fee',
  other: 'Other cost',
  payout: 'Payout',
}

export const isPayout = (item: PropMoney) => item.kind === 'payout'
/** Collected adds, everything else was paid out of the trader's pocket. */
export const moneyDelta = (item: PropMoney) => (isPayout(item) ? item.amount : -item.amount)

export interface PropTotals {
  invested: number
  collected: number
  net: number
}

export function propTotals(money: PropMoney[]): PropTotals {
  const collected = sum(money.filter(isPayout).map((item) => item.amount))
  const invested = sum(money.filter((item) => !isPayout(item)).map((item) => item.amount))
  return { invested, collected, net: cents(collected - invested) }
}

/** "Apex 50K", with a number when the same firm and size repeats. */
export function accountNames(accounts: PropAccount[]): Map<string, string> {
  const base = ({ firm, size }: PropAccount) =>
    `${firm} ${size % 1000 === 0 ? `${size / 1000}K` : size.toLocaleString('en-US')}`
  const same = new Map<string, PropAccount[]>()
  const inOrder = accounts.toSorted((a, b) => a.startedOn.localeCompare(b.startedOn))
  for (const account of inOrder) same.set(base(account), [...(same.get(base(account)) ?? []), account])
  return new Map(
    [...same].flatMap(([name, group]) =>
      group.map((account, index) => [account.id, group.length > 1 ? `${name} #${index + 1}` : name] as const),
    ),
  )
}

export interface PropPoint extends PropTotals {
  date: ISODate
}

/** Running totals at the end of each day with a cost or payout. */
export function propSeries(money: PropMoney[]): PropPoint[] {
  const byDate = new Map<ISODate, PropMoney[]>()
  for (const item of money) byDate.set(item.date, [...(byDate.get(item.date) ?? []), item])
  let invested = 0
  let collected = 0
  return [...byDate].toSorted(([a], [b]) => a.localeCompare(b)).map(([date, items]) => {
    const day = propTotals(items)
    invested = cents(invested + day.invested)
    collected = cents(collected + day.collected)
    return { date, invested, collected, net: cents(collected - invested) }
  })
}

/** Funded accounts and capital after each change. An account that ends stops counting that day. */
function fundedSeries(accounts: PropAccount[]) {
  const changes = accounts
    .filter((account) => account.fundedOn)
    .flatMap((account) => [
      { date: account.fundedOn!, count: 1, capital: account.size },
      ...(account.endedOn ? [{ date: account.endedOn, count: -1, capital: -account.size }] : []),
    ])
    .toSorted((a, b) => a.date.localeCompare(b.date) || a.count - b.count)
  let count = 0
  let capital = 0
  return changes.map((change) => {
    count += change.count
    capital = cents(capital + change.capital)
    return { date: change.date, count, capital }
  })
}

/** Payouts come in lumps, so a pace needs a few of them over some weeks. */
export const PACE_MIN_PAYOUTS = 2
export const PACE_MIN_DAYS = 14
const MAX_DAYS_AHEAD = 3650

export interface PropProgress {
  step: PropStep
  current: number
  /** 0–100. */
  pct: number
  /** First day the target was met. It stays reached if an account is lost later. */
  reachedOn: ISODate | null
  /** Expected date if payouts and costs continue as so far; only for amounts of money. */
  estimate: ISODate | null
  isLate: boolean
}

export function propRoadmap(book: PropFirms, today: ISODate): PropProgress[] {
  const series = propSeries(book.money)
  const funded = fundedSeries(book.accounts)
  const first = series[0]
  const last = series.at(-1)
  const days = first ? daysBetween(first.date, today) + 1 : 0
  const hasPace = days >= PACE_MIN_DAYS && book.money.filter(isPayout).length >= PACE_MIN_PAYOUTS

  const measure = (metric: Exclude<PropMetric, 'manual'>): { date: ISODate; value: number }[] =>
    metric === 'funded'
      ? funded.map(({ date, count }) => ({ date, value: count }))
      : metric === 'capital'
        ? funded.map(({ date, capital }) => ({ date, value: capital }))
        : series.map((point) => ({ date: point.date, value: metric === 'net' ? point.net : point.collected }))

  return book.steps.map((step) => {
    if (step.metric === 'manual') {
      const reachedOn = step.doneOn
      return { step, current: 0, pct: reachedOn ? 100 : 0, reachedOn, estimate: null, isLate: late(step, reachedOn) }
    }
    const points = measure(step.metric)
    const current = points.at(-1)?.value ?? 0
    const reachedOn = points.find((point) => point.value >= step.target)?.date ?? null
    const isMoney = step.metric === 'collected' || step.metric === 'net'
    const perDay = isMoney && hasPace && last ? current / days : 0
    const ahead = perDay > 0 ? Math.ceil((step.target - current) / perDay) : Infinity
    return {
      step,
      current,
      pct: reachedOn ? 100 : clamp(percentOf(current, step.target), 0, 100),
      reachedOn,
      estimate: !reachedOn && ahead <= MAX_DAYS_AHEAD ? addDays(today, ahead) : null,
      isLate: late(step, reachedOn),
    }
  })

  function late(step: PropStep, reachedOn: ISODate | null) {
    return step.dueOn !== null && (reachedOn ?? today) > step.dueOn
  }
}

export interface PropSummary extends PropTotals {
  payouts: number
  funded: PropAccount[]
  fundedCapital: number
  evaluating: PropAccount[]
  /** Evaluations that ended either way: funded, or lost before being funded. */
  passed: number
  decided: number
}

export function propSummary({ accounts, money }: PropFirms): PropSummary {
  const funded = accounts.filter((account) => account.status === 'funded')
  const passed = accounts.filter((account) => account.fundedOn).length
  const failedFirst = accounts.filter((account) => account.status === 'failed' && !account.fundedOn).length
  return {
    ...propTotals(money),
    payouts: money.filter(isPayout).length,
    funded,
    fundedCapital: sum(funded.map((account) => account.size)),
    evaluating: accounts.filter((account) => account.status === 'evaluation'),
    passed,
    decided: passed + failedFirst,
  }
}

export interface FirmTotals extends PropTotals {
  firm: string
  accounts: number
  funded: number
}

/** Money without an account is grouped as general costs. */
export const NO_ACCOUNT = 'General'

export function firmTotals({ accounts, money }: PropFirms): FirmTotals[] {
  const firmOf = new Map(accounts.map((account) => [account.id, account.firm]))
  const firms = [...new Set(accounts.map((account) => account.firm))].sort((a, b) => a.localeCompare(b))
  const rows = firms.map((firm) => {
    const own = accounts.filter((account) => account.firm === firm)
    return {
      firm,
      accounts: own.length,
      funded: own.filter((account) => account.status === 'funded').length,
      ...propTotals(money.filter((item) => item.accountId && firmOf.get(item.accountId) === firm)),
    }
  })
  const general = money.filter((item) => item.accountId === null)
  return general.length
    ? [...rows, { firm: NO_ACCOUNT, accounts: 0, funded: 0, ...propTotals(general) }]
    : rows
}

export type PropEvent = { id: string; date: ISODate; accountId: string | null; note: string } & (
  | { type: 'money'; money: PropMoney }
  | { type: 'started' | 'funded' | 'failed' | 'closed' }
)

/** Everything done with the firms, newest first. */
export function propActivity({ accounts, money }: PropFirms): PropEvent[] {
  // On the same day an account starts, is paid for, gets funded and ends, in that order.
  const order = { started: 0, money: 1, funded: 2, failed: 3, closed: 3 }
  const events: PropEvent[] = [
    ...money.map((item): PropEvent => ({
      id: item.id, date: item.date, accountId: item.accountId, note: item.note, type: 'money', money: item,
    })),
    ...accounts.flatMap((account): PropEvent[] => {
      const base = { accountId: account.id, note: '' }
      return [
        { ...base, id: `${account.id}-started`, date: account.startedOn, type: 'started' },
        ...(account.fundedOn ? [{ ...base, id: `${account.id}-funded`, date: account.fundedOn, type: 'funded' as const }] : []),
        ...(account.endedOn && (account.status === 'failed' || account.status === 'closed')
          ? [{ ...base, id: `${account.id}-ended`, date: account.endedOn, type: account.status }]
          : []),
      ]
    }),
  ]
  return events.sort((a, b) => b.date.localeCompare(a.date) || order[b.type] - order[a.type])
}
