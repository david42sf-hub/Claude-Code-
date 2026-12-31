import { ArrowDown, ArrowUp, Check, Pencil, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ChartCard, type Series } from '../components/charts/ChartCard'
import { COLORS, TrendChart } from '../components/charts/charts'
import { AccountDialog, MoneyDialog, STATUS_LABEL, StepDialog } from '../components/PropDialogs'
import { Amount, Badge, Button, Card, DataTable, IconButton, Meter, PageHeader, Signed, Stat, pnlTone, type Tone } from '../components/ui'
import { mediumDate, shortDate } from '../domain/dates'
import { cents, percentOf } from '../domain/money'
import {
  EXAMPLE_STEPS,
  KIND_LABEL,
  PACE_MIN_DAYS,
  PACE_MIN_PAYOUTS,
  accountNames,
  firmTotals,
  isPayout,
  moneyDelta,
  propActivity,
  propRoadmap,
  propSeries,
  propSummary,
  propTotals,
  type PropEvent,
  type PropProgress,
} from '../domain/propFirms'
import type { PropAccount, PropMoney, PropStatus, PropStep } from '../domain/types'
import { changeOf, percent, plural, shareOf, signedUsd, sizeOf, usd } from '../lib/format'
import { useAccount } from '../state/account'

type Open =
  | { kind: 'account'; account: PropAccount | null }
  | { kind: 'money'; item: PropMoney | null; as: 'cost' | 'payout' }
  | { kind: 'step'; step: PropStep | null }

const STATUS_TONE: Record<PropStatus, Tone> = { evaluation: 'out', funded: 'up', failed: 'down', closed: 'muted' }
const STATUS_ORDER: PropStatus[] = ['funded', 'evaluation', 'closed', 'failed']
const MONEY_SERIES: Series[] = [
  { key: 'invested', name: 'Invested', color: COLORS.withdrawn },
  { key: 'collected', name: 'Collected', color: COLORS.up },
]
const PAGE = 15

export function PropFirms() {
  const { workspace, calendarDay, savePropFirms } = useAccount()
  const book = workspace.propFirms
  const [open, setOpen] = useState<Open | null>(null)
  const { summary, steps, series, firms, names } = useMemo(
    () => ({
      summary: propSummary(book),
      steps: propRoadmap(book, calendarDay),
      series: propSeries(book.money),
      firms: firmTotals(book),
      names: accountNames(book.accounts),
    }),
    [book, calendarDay],
  )
  const { invested, collected, net } = summary
  const move = (index: number, by: number) => {
    const next = [...book.steps]
    next.splice(index + by, 0, ...next.splice(index, 1))
    savePropFirms({ ...book, steps: next })
  }

  return (
    <>
      <PageHeader
        title="Prop Firms"
        description="Your roadmap, your accounts, and what you invest and collect. Kept apart from your own account balance."
      >
        <Button onClick={() => setOpen({ kind: 'account', account: null })}>Add account</Button>
        <Button onClick={() => setOpen({ kind: 'money', item: null, as: 'cost' })}>Add cost</Button>
        <Button variant="primary" onClick={() => setOpen({ kind: 'money', item: null, as: 'payout' })}>
          Add payout
        </Button>
      </PageHeader>

      <Card>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-4">
          <Stat size="lg" label="Invested" value={usd(invested)} hint="Fees, resets and other costs" />
          <Stat
            size="lg"
            label="Collected"
            value={usd(collected)}
            hint={`${plural(summary.payouts, 'payout')}${invested > 0 ? `, ${shareOf(collected, invested)} of invested` : ''}`}
          />
          <Stat
            size="lg"
            label="Net result"
            value={signedUsd(net)}
            tone={pnlTone(net)}
            hint={invested > 0 ? `${changeOf(net, invested)} on what you invested` : undefined}
          />
          <Stat
            size="lg"
            label="Funded capital"
            value={usd(summary.fundedCapital)}
            hint={`${plural(summary.funded.length, 'funded account')}, ${summary.evaluating.length} in evaluation`}
          />
        </dl>
      </Card>

      <Card
        title="Your prop firm roadmap"
        subtitle={steps.length ? `${steps.filter((item) => item.reachedOn).length} of ${plural(steps.length, 'step')} reached` : undefined}
        action={
          steps.length > 0 && (
            <Button className="-my-1" onClick={() => setOpen({ kind: 'step', step: null })}>
              <Plus size={15} aria-hidden /> Add step
            </Button>
          )
        }
      >
        {steps.length ? (
          <>
            <ol>
              {steps.map((item, index) => (
                <Step
                  key={item.step.id}
                  item={item}
                  index={index}
                  isNext={steps.findIndex((other) => !other.reachedOn) === index}
                  isLast={index === steps.length - 1}
                  onEdit={() => setOpen({ kind: 'step', step: item.step })}
                  onMove={(by) => move(index, by)}
                />
              ))}
            </ol>
            <p className="mt-5 border-t pt-4 text-sm text-faint">
              Steps update with your accounts and money, and stay reached if you lose an account later.
              Estimated dates assume you keep collecting and paying at the average rate so far, from{' '}
              {PACE_MIN_PAYOUTS} payouts and {PACE_MIN_DAYS} days on. Theoretical, not guaranteed.
            </p>
          </>
        ) : (
          <div className="py-4">
            <p className="max-w-xl text-muted">
              Write your own steps: funded accounts, capital, payouts, net profit or anything you want to
              mark as done. Each one shows its progress and the day you reached it.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => setOpen({ kind: 'step', step: null })}>
                Add my first step
              </Button>
              <Button
                onClick={() =>
                  savePropFirms({ ...book, steps: EXAMPLE_STEPS.map((step) => ({ ...step, id: crypto.randomUUID() })) })
                }
              >
                Start from an example
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Accounts accounts={book.accounts} money={book.money} names={names} onEdit={(account) => setOpen({ kind: 'account', account })} />

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="Invested and collected"
          subtitle="Running totals"
          legend={MONEY_SERIES}
          rows={series}
          rowKey={(row) => row.date}
          emptyMessage="Add a cost or a payout to see this chart."
          columns={[
            { header: 'Date', cell: (row) => mediumDate(row.date) },
            { header: 'Invested', cell: (row) => usd(row.invested) },
            { header: 'Collected', cell: (row) => usd(row.collected) },
            {
              header: 'Net',
              cell: (row) => <Amount below pct={changeOf(row.net, row.invested)}><Signed value={row.net}>{signedUsd(row.net)}</Signed></Amount>,
            },
          ]}
        >
          <TrendChart
            label="Line chart of the money invested in and collected from prop firms"
            data={series.map(({ date, invested, collected }) => ({ x: date, invested, collected }))}
            series={MONEY_SERIES}
            formatX={shortDate}
            formatXLong={mediumDate}
          />
        </ChartCard>
        <Card title="By firm" subtitle="What each one costs you and pays you">
          {firms.length ? (
            <DataTable
              caption="Prop firm totals"
              rows={firms}
              rowKey={(row) => `${row.accounts}-${row.firm}`}
              columns={[
                {
                  header: 'Firm',
                  cell: (row) => (
                    <span>
                      {row.firm}
                      <span className="block text-xs text-faint">
                        {row.accounts ? `${plural(row.accounts, 'account')}, ${row.funded} funded` : 'No specific account'}
                      </span>
                    </span>
                  ),
                },
                { header: 'Invested', cell: (row) => <Amount below pct={shareOf(row.invested, invested)}>{usd(row.invested)}</Amount> },
                { header: 'Collected', cell: (row) => <Amount below pct={shareOf(row.collected, collected)}>{usd(row.collected)}</Amount> },
                {
                  header: 'Net',
                  cell: (row) => <Amount below pct={changeOf(row.net, row.invested)}><Signed value={row.net}>{signedUsd(row.net)}</Signed></Amount>,
                },
              ]}
            />
          ) : (
            <p className="py-8 text-center text-sm text-faint">Your firms appear here.</p>
          )}
          {firms.length > 0 && (
            <p className="mt-4 text-sm text-faint">
              Invested and collected show their share of your total; net compares with what you invested in that firm.
              {summary.decided > 0 &&
                ` You passed ${summary.passed} of ${plural(summary.decided, 'finished evaluation')} (${shareOf(summary.passed, summary.decided, 0)}).`}
            </p>
          )}
        </Card>
      </div>

      <Activity events={propActivity(book)} names={names} onEdit={(item) => setOpen({ kind: 'money', item, as: 'cost' })} />

      {open?.kind === 'account' && <AccountDialog account={open.account} onClose={() => setOpen(null)} />}
      {open?.kind === 'money' && <MoneyDialog item={open.item} kind={open.as} onClose={() => setOpen(null)} />}
      {open?.kind === 'step' && <StepDialog step={open.step} onClose={() => setOpen(null)} />}
    </>
  )
}

function Step({ item, index, isNext, isLast, onEdit, onMove }: {
  item: PropProgress
  index: number
  isNext: boolean
  isLast: boolean
  onEdit: () => void
  onMove: (by: number) => void
}) {
  const { step, current, pct, reachedOn, estimate, isLate } = item
  const show = (value: number) => (step.metric === 'funded' ? plural(value, 'funded account') : usd(value))
  const progress =
    step.metric === 'manual'
      ? 'Marked by hand'
      : step.metric === 'funded'
        ? `${current} of ${show(step.target)}`
        : `${show(current)} of ${show(step.target)} ${{ capital: 'funded', collected: 'collected', net: 'net profit' }[step.metric]}`
  const node = reachedOn
    ? 'border-up-mark bg-up-mark text-page'
    : isNext
      ? 'border-up-mark bg-page text-up ring-4 ring-up-mark/20'
      : 'border-line-strong bg-page text-faint'
  return (
    <li aria-current={isNext ? 'step' : undefined} className="grid grid-cols-[40px_minmax(0,1fr)] gap-x-4">
      <div className="relative flex justify-center">
        {!isLast && <span className={`absolute top-10 bottom-0 w-1 ${reachedOn ? 'bg-up-mark' : 'bg-line'}`} />}
        <span className={`relative flex size-10 shrink-0 items-center justify-center rounded-full border-2 font-semibold ${node}`}>
          {reachedOn ? <Check size={18} strokeWidth={3} aria-label="Reached" /> : index + 1}
        </span>
      </div>
      <div className={`flex flex-wrap items-start gap-x-6 gap-y-3 ${isLast ? '' : 'pb-8'}`}>
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="font-semibold break-words">{step.title}</h3>
          <p className="mt-0.5 text-sm text-muted tabular-nums">
            {progress}
            {step.metric !== 'manual' && ` (${percent(pct, 0)})`}
          </p>
          <div className="mt-2.5 max-w-xl">
            <Meter label={`${step.title}: progress`} value={pct} />
          </div>
        </div>
        <div className="flex basis-full items-start justify-between gap-2 sm:basis-auto sm:gap-4 sm:justify-end">
          <p className="text-sm text-muted sm:text-right">
            {reachedOn ? (
              <span className="block font-medium whitespace-nowrap text-up">Reached {mediumDate(reachedOn)}</span>
            ) : (
              estimate && <span className="block">Est. {mediumDate(estimate)}</span>
            )}
            {step.dueOn && (
              <span className={`block ${isLate ? 'text-warn' : 'text-faint'}`}>
                Goal {mediumDate(step.dueOn)}
                {isLate && (reachedOn ? ', reached later' : ', overdue')}
              </span>
            )}
            {!reachedOn && !estimate && !step.dueOn && <span className="text-faint">No date yet</span>}
          </p>
          <span className="-mt-1.5 -mr-2 inline-flex shrink-0">
            <IconButton label={`Move ${step.title} up`} disabled={index === 0} onClick={() => onMove(-1)}>
              <ArrowUp size={15} />
            </IconButton>
            <IconButton label={`Move ${step.title} down`} disabled={isLast} onClick={() => onMove(1)}>
              <ArrowDown size={15} />
            </IconButton>
            <IconButton label={`Edit ${step.title}`} onClick={onEdit}>
              <Pencil size={15} />
            </IconButton>
          </span>
        </div>
      </div>
    </li>
  )
}

function Accounts({ accounts, money, names, onEdit }: {
  accounts: PropAccount[]
  money: PropMoney[]
  names: Map<string, string>
  onEdit: (account: PropAccount) => void
}) {
  const [filter, setFilter] = useState<'all' | PropStatus>('all')
  const rows = accounts
    .filter((account) => filter === 'all' || account.status === filter)
    .toSorted(
      (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || b.startedOn.localeCompare(a.startedOn),
    )
  const totals = new Map(accounts.map(({ id }) => [id, propTotals(money.filter((item) => item.accountId === id))]))
  const dates = (account: PropAccount) =>
    account.endedOn
      ? `${STATUS_LABEL[account.status]} ${mediumDate(account.endedOn)}`
      : account.fundedOn
        ? `Funded ${mediumDate(account.fundedOn)}`
        : `Started ${mediumDate(account.startedOn)}`

  return (
    <Card
      title="Accounts"
      subtitle={plural(rows.length, 'account')}
      action={
        accounts.length > 1 && (
          <label className="-my-1 block">
            <span className="sr-only">Status</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} className="control">
              <option value="all">All accounts</option>
              {STATUS_ORDER.map((status) => <option key={status} value={status}>{STATUS_LABEL[status]}</option>)}
            </select>
          </label>
        )
      }
    >
      {rows.length ? (
        <>
          <DataTable
            caption="Prop firm accounts"
            rows={rows}
            rowKey={(account) => account.id}
            pinLast
            columns={[
              {
                header: 'Account',
                cell: (account) => (
                  <span className="block">
                    <span className="block max-w-32 truncate sm:max-w-60" title={names.get(account.id)}>{names.get(account.id)}</span>
                    <span className="block max-w-32 truncate text-xs text-faint sm:max-w-60" title={account.note}>
                      {account.note || dates(account)}
                    </span>
                  </span>
                ),
              },
              {
                header: 'Status',
                align: 'left',
                cell: (account) => <Badge tone={STATUS_TONE[account.status]}>{STATUS_LABEL[account.status]}</Badge>,
              },
              {
                header: 'Result',
                cell: (account) => (
                  <Amount below pct={changeOf(account.result, account.size)}>
                    <Signed value={account.result}>{signedUsd(account.result)}</Signed>
                  </Amount>
                ),
              },
              {
                header: 'Size',
                cell: (account) => (account.contracts ? sizeOf({ minis: account.contracts, unit: account.unit }) : '—'),
              },
              {
                header: 'Target',
                cell: (account) =>
                  account.profitTarget ? (
                    <Amount below pct={`${percent(Math.max(0, percentOf(account.result, account.profitTarget)), 0)} done`}>
                      {usd(account.profitTarget)}
                    </Amount>
                  ) : (
                    '—'
                  ),
              },
              {
                header: 'Max loss',
                cell: (account) =>
                  account.maxLoss ? <Amount below pct={shareOf(-account.maxLoss, account.size)}>{usd(-account.maxLoss)}</Amount> : '—',
              },
              { header: 'Invested', cell: (account) => usd(totals.get(account.id)!.invested) },
              { header: 'Collected', cell: (account) => usd(totals.get(account.id)!.collected) },
              {
                header: 'Net',
                cell: (account) => {
                  const own = totals.get(account.id)!
                  return <Amount below pct={changeOf(own.net, own.invested)}><Signed value={own.net}>{signedUsd(own.net)}</Signed></Amount>
                },
              },
              {
                header: 'Edit',
                cell: (account) => (
                  <IconButton className="-my-1.5" label={`Edit ${names.get(account.id)}`} onClick={() => onEdit(account)}>
                    <Pencil size={15} />
                  </IconButton>
                ),
              },
            ]}
          />
          <p className="mt-4 text-sm text-faint">
            Result and max loss compare with the account size, and net with what you invested in it. The
            result is money inside the firm: it counts as yours only when you add the payout.
          </p>
        </>
      ) : (
        <p className="py-8 text-center text-sm text-faint">
          {accounts.length ? 'No accounts with this status.' : 'Add each account you buy or get funded with.'}
        </p>
      )}
    </Card>
  )
}

const EVENT_LABEL = { started: 'Account started', funded: 'Funded', failed: 'Account failed', closed: 'Account closed' }

function Activity({ events, names, onEdit }: {
  events: PropEvent[]
  names: Map<string, string>
  onEdit: (item: PropMoney) => void
}) {
  const [filter, setFilter] = useState<'all' | 'payouts' | 'costs' | 'accounts'>('all')
  const [limit, setLimit] = useState(PAGE)
  const rows = events.filter((event) =>
    filter === 'all'
      ? true
      : filter === 'accounts'
        ? event.type !== 'money'
        : event.type === 'money' && isPayout(event.money) === (filter === 'payouts'),
  )
  const total = cents(rows.reduce((value, event) => value + (event.type === 'money' ? moneyDelta(event.money) : 0), 0))
  return (
    <Card
      title="Activity"
      subtitle={filter === 'accounts' || !rows.length ? 'Everything you do with the firms' : `${signedUsd(total)} in this list`}
      action={
        events.length > 0 && (
          <label className="-my-1 block">
            <span className="sr-only">Show</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} className="control">
              <option value="all">Everything</option>
              <option value="payouts">Payouts</option>
              <option value="costs">Costs</option>
              <option value="accounts">Accounts</option>
            </select>
          </label>
        )
      }
    >
      {rows.length ? (
        <DataTable
          caption="Prop firm activity"
          rows={rows.slice(0, limit)}
          rowKey={(event) => event.id}
          pinLast
          columns={[
            { header: 'Date', cell: (event) => mediumDate(event.date) },
            {
              header: 'What',
              align: 'left',
              cell: (event) => (
                <span className="block">
                  {event.type === 'money' ? KIND_LABEL[event.money.kind] : EVENT_LABEL[event.type]}
                  {event.note && <span className="block max-w-52 truncate text-xs text-faint" title={event.note}>{event.note}</span>}
                </span>
              ),
            },
            {
              header: 'Amount',
              cell: (event) =>
                event.type === 'money' ? <Signed value={moneyDelta(event.money)}>{signedUsd(moneyDelta(event.money))}</Signed> : '—',
            },
            { header: 'Account', cell: (event) => (event.accountId ? names.get(event.accountId) : '—') },
            {
              header: 'Edit',
              cell: (event) =>
                event.type === 'money' && (
                  <IconButton
                    className="-my-1.5"
                    label={`Edit ${KIND_LABEL[event.money.kind].toLowerCase()} of ${mediumDate(event.date)}`}
                    onClick={() => onEdit(event.money)}
                  >
                    <Pencil size={15} />
                  </IconButton>
                ),
            },
          ]}
        />
      ) : (
        <p className="py-8 text-center text-sm text-faint">Costs, payouts and account changes are listed here.</p>
      )}
      {rows.length > limit && (
        <div className="mt-4 flex items-center justify-center gap-4 text-sm text-muted">
          <span>Showing {limit} of {rows.length}</span>
          <Button onClick={() => setLimit(limit + PAGE * 2)}>Show more</Button>
        </div>
      )}
    </Card>
  )
}
