import { useState, type FormEvent, type ReactNode } from 'react'
import { cents, parseMoney } from '../domain/money'
import { KIND_LABEL, accountNames, propTotals } from '../domain/propFirms'
import type {
  ContractUnit,
  PropAccount,
  PropMetric,
  PropMoney,
  PropMoneyKind,
  PropStatus,
  PropStep,
} from '../domain/types'
import {
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  propAccountProblem,
  propMoneyProblem,
  propStepProblem,
} from '../domain/validation'
import { plural, usd } from '../lib/format'
import { useAccount } from '../state/account'
import { UnitField } from './UnitField'
import { Button, Dialog, Field, Notice } from './ui'

export const STATUS_LABEL: Record<PropStatus, string> = {
  evaluation: 'Evaluation',
  funded: 'Funded',
  failed: 'Failed',
  closed: 'Closed',
}
const METRIC_LABEL: Record<PropMetric, string> = {
  funded: 'Funded accounts at the same time',
  capital: 'Funded capital at the same time',
  collected: 'Total collected in payouts',
  net: 'Net profit (collected minus invested)',
  manual: 'Something I mark as done',
}

const newId = () => crypto.randomUUID()
const plain = (value: number | null) => (value === null ? '' : String(value))
/** Blank is "not set"; text that is not an amount becomes NaN, so validation rejects it. */
const optional = (text: string) => (text.trim() ? (parseMoney(text) ?? Number.NaN) : null)
const required = (text: string) => parseMoney(text) ?? Number.NaN

function Text({ label, value, onChange, hint, money = false, ...props }: {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string
  money?: boolean
  autoFocus?: boolean
  maxLength?: number
  placeholder?: string
  list?: string
}) {
  return (
    <Field label={label} hint={hint}>
      {(field) => (
        <input
          {...field}
          {...props}
          type="text"
          inputMode={money ? 'decimal' : undefined}
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="control"
        />
      )}
    </Field>
  )
}

function DateField({ label, value, onChange, max, hint }: {
  label: string
  value: string
  onChange: (value: string) => void
  max?: string
  hint?: string
}) {
  return (
    <Field label={label} hint={hint}>
      {(field) => (
        <input {...field} type="date" max={max} value={value} onChange={(event) => onChange(event.target.value)} className="control" />
      )}
    </Field>
  )
}

function Select<T extends string>({ label, value, onChange, options }: {
  label: string
  value: T
  onChange: (value: T) => void
  options: [T, string][]
}) {
  return (
    <Field label={label}>
      {(field) => (
        <select {...field} value={value} onChange={(event) => onChange(event.target.value as T)} className="control">
          {options.map(([key, text]) => (
            <option key={key} value={key}>{text}</option>
          ))}
        </select>
      )}
    </Field>
  )
}

/** Shared frame: shows the first problem on submit, with an optional second-tap delete. */
function Form({ title, problem, saveLabel, onSave, onClose, onDelete, deleteWarning, children }: {
  title: string
  problem: string | null
  saveLabel: string
  onSave: () => void
  onClose: () => void
  onDelete?: () => void
  deleteWarning?: string
  children: ReactNode
}) {
  const [submitted, setSubmitted] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (problem) return
    onSave()
    onClose()
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        {children}
        {submitted && problem && (
          <div role="alert">
            <Notice tone="down">{problem}</Notice>
          </div>
        )}
        {deleting && <Notice tone="warn">{deleteWarning}</Notice>}
        <div className="mt-1 flex flex-wrap justify-end gap-2">
          {onDelete && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                if (deleteWarning && !deleting) return setDeleting(true)
                onDelete()
                onClose()
              }}
            >
              {deleting ? 'Delete anyway' : 'Delete'}
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">{saveLabel}</Button>
        </div>
      </form>
    </Dialog>
  )
}

const pair = 'grid gap-4 min-[440px]:grid-cols-2'

export function AccountDialog({ account, onClose }: { account: PropAccount | null; onClose: () => void }) {
  const { workspace, savePropFirms, calendarDay } = useAccount()
  const book = workspace.propFirms
  const [firm, setFirm] = useState(account?.firm ?? '')
  const [size, setSize] = useState(plain(account?.size ?? null))
  const [status, setStatus] = useState<PropStatus>(account?.status ?? 'evaluation')
  const [startedOn, setStartedOn] = useState(account?.startedOn ?? calendarDay)
  const [fundedOn, setFundedOn] = useState(account?.fundedOn ?? '')
  const [endedOn, setEndedOn] = useState(account?.endedOn ?? '')
  const [isDown, setIsDown] = useState((account?.result ?? 0) < 0)
  const [result, setResult] = useState(account?.result ? plain(Math.abs(account.result)) : '')
  const [target, setTarget] = useState(plain(account?.profitTarget ?? null))
  const [maxLoss, setMaxLoss] = useState(plain(account?.maxLoss ?? null))
  const [contracts, setContracts] = useState(plain(account?.contracts ?? null))
  const [unit, setUnit] = useState<ContractUnit>(account?.unit ?? 'mini')
  const [note, setNote] = useState(account?.note ?? '')
  const [cost, setCost] = useState('')
  const [count, setCount] = useState('1')

  const ended = status === 'failed' || status === 'closed'
  const amount = result.trim() ? required(result) : 0
  const others = book.accounts.filter((item) => item.id !== account?.id)
  const firms = [...new Set(others.map((item) => item.firm))]
  const next: PropAccount = {
    id: account?.id ?? newId(),
    // "apex" and "Apex" are the same firm.
    firm: firms.find((item) => item.toLowerCase() === firm.trim().toLowerCase()) ?? firm.trim(),
    size: required(size),
    status,
    startedOn,
    fundedOn: status === 'evaluation' ? null : fundedOn || null,
    endedOn: ended ? endedOn || null : null,
    result: cents(isDown ? -Math.abs(amount) : amount),
    profitTarget: optional(target),
    maxLoss: optional(maxLoss),
    contracts: optional(contracts),
    unit,
    note: note.trim(),
  }
  const paid = optional(cost)
  const copies = Number(count)
  const problem =
    propAccountProblem(next) ??
    ([startedOn, next.fundedOn, next.endedOn].some((date) => date && date > calendarDay)
      ? 'A date is in the future.'
      : !Number.isInteger(copies) || copies < 1 || copies > 20
        ? 'Add between 1 and 20 accounts.'
        : paid !== null && !(paid >= 0)
          ? 'The amount paid is not valid.'
          : null)

  const changeStatus = (value: PropStatus) => {
    setStatus(value)
    if (value === 'funded' && !fundedOn) setFundedOn(calendarDay)
    if ((value === 'failed' || value === 'closed') && !endedOn) setEndedOn(calendarDay)
  }
  const save = () => {
    if (account)
      return savePropFirms({ ...book, accounts: book.accounts.map((item) => (item.id === account.id ? next : item)) })
    const added = Array.from({ length: copies }, () => ({ ...next, id: newId() }))
    const fees: PropMoney[] = paid
      ? added.map(({ id }) => ({ id: newId(), date: startedOn, accountId: id, kind: 'evaluation', amount: paid, note: '' }))
      : []
    savePropFirms({ ...book, accounts: [...book.accounts, ...added], money: [...book.money, ...fees] })
  }
  const linked = account ? book.money.filter((item) => item.accountId === account.id) : []
  const { invested, collected } = propTotals(linked)

  return (
    <Form
      title={account ? 'Edit account' : 'Add prop firm account'}
      problem={problem}
      saveLabel={account ? 'Save changes' : copies > 1 && copies <= 20 ? `Add ${plural(copies, 'account')}` : 'Add account'}
      onSave={save}
      onClose={onClose}
      onDelete={
        account
          ? () =>
              savePropFirms({
                ...book,
                accounts: others,
                money: book.money.filter((item) => item.accountId !== account.id),
              })
          : undefined
      }
      deleteWarning={
        linked.length
          ? `This also deletes what you recorded for it: ${usd(invested)} invested and ${usd(collected)} collected. If you lost or closed the account, change its status instead and the money still counts.`
          : 'If you lost or closed the account, change its status instead. Deleting removes it from your history.'
      }
    >
      <div className={pair}>
        <Text label="Firm" value={firm} onChange={setFirm} maxLength={MAX_NAME_LENGTH} list="prop-firms" autoFocus={!account} />
        <datalist id="prop-firms">
          {firms.map((item) => <option key={item} value={item} />)}
        </datalist>
        <Text label="Account size (USD)" value={size} onChange={setSize} money placeholder="50,000" />
        <Select label="Status" value={status} onChange={changeStatus} options={Object.entries(STATUS_LABEL) as [PropStatus, string][]} />
        <DateField label="Started on" value={startedOn} onChange={setStartedOn} max={calendarDay} />
        {status !== 'evaluation' && (
          <DateField
            label={status === 'funded' ? 'Funded on' : 'Funded on (optional)'}
            value={fundedOn}
            onChange={setFundedOn}
            max={calendarDay}
            hint={ended ? 'Leave empty if it never was' : undefined}
          />
        )}
        {ended && (
          <DateField label={status === 'failed' ? 'Failed on' : 'Closed on'} value={endedOn} onChange={setEndedOn} max={calendarDay} />
        )}
      </div>
      {!account && (
        <div className={pair}>
          <Text label="Paid for each one (optional)" value={cost} onChange={setCost} money hint="Saved as an evaluation fee" />
          <Text label="How many" value={count} onChange={setCount} money hint="Several equal accounts at once" />
        </div>
      )}
      <div className={pair}>
        <Select label="Result so far" value={isDown ? 'down' : 'up'} onChange={(value) => setIsDown(value === 'down')} options={[['up', 'In profit'], ['down', 'In loss']]} />
        <Text label="Amount (USD)" value={result} onChange={setResult} money placeholder="0" />
        <Text label="Profit target (optional)" value={target} onChange={setTarget} money />
        <Text label="Max loss (optional)" value={maxLoss} onChange={setMaxLoss} money />
        <Text label={`${unit === 'micro' ? 'Micros' : 'Minis'} per trade (optional)`} value={contracts} onChange={setContracts} money />
        <UnitField value={unit} onChange={setUnit} />
      </div>
      <Text label="Note (optional)" value={note} onChange={setNote} maxLength={MAX_NOTE_LENGTH} />
    </Form>
  )
}

export function MoneyDialog({ item, kind: initialKind, onClose }: {
  item: PropMoney | null
  kind: 'cost' | 'payout'
  onClose: () => void
}) {
  const { workspace, savePropFirms, calendarDay } = useAccount()
  const book = workspace.propFirms
  const isPayout = item ? item.kind === 'payout' : initialKind === 'payout'
  const names = accountNames(book.accounts)
  const open = book.accounts.filter((account) => account.status === (isPayout ? 'funded' : 'evaluation'))
  const [kind, setKind] = useState<PropMoneyKind>(item?.kind ?? (isPayout ? 'payout' : 'evaluation'))
  const [accountId, setAccountId] = useState(item ? (item.accountId ?? '') : open.length === 1 ? open[0]!.id : '')
  const [amount, setAmount] = useState(plain(item?.amount ?? null))
  const [date, setDate] = useState(item?.date ?? calendarDay)
  const [note, setNote] = useState(item?.note ?? '')
  const next: PropMoney = {
    id: item?.id ?? newId(),
    date,
    accountId: accountId || null,
    kind,
    amount: required(amount),
    note: note.trim(),
  }
  const others = book.money.filter((other) => other.id !== next.id)
  return (
    <Form
      title={`${item ? 'Edit' : 'Add'} ${isPayout ? 'payout' : 'cost'}`}
      problem={propMoneyProblem(next) ?? (date > calendarDay ? 'The date is in the future.' : null)}
      saveLabel={item ? 'Save changes' : isPayout ? 'Add payout' : 'Add cost'}
      onSave={() => savePropFirms({ ...book, money: [...others, next] })}
      onClose={onClose}
      onDelete={item ? () => savePropFirms({ ...book, money: others }) : undefined}
      deleteWarning={item ? `${usd(item.amount)} is removed from your totals.` : undefined}
    >
      <div className={pair}>
        <Text label="Amount (USD)" value={amount} onChange={setAmount} money autoFocus={!item} hint={isPayout ? "What reached you, after the firm's share" : undefined} />
        <DateField label="Date" value={date} onChange={setDate} max={calendarDay} />
      </div>
      {!isPayout && (
        <Select
          label="Type of cost"
          value={kind}
          onChange={setKind}
          options={(Object.entries(KIND_LABEL) as [PropMoneyKind, string][]).filter(([key]) => key !== 'payout')}
        />
      )}
      <Select
        label="Account"
        value={accountId}
        onChange={setAccountId}
        options={[
          ['', 'No specific account'],
          ...book.accounts.map((account): [string, string] => [account.id, `${names.get(account.id)} (${STATUS_LABEL[account.status]})`]),
        ]}
      />
      <Text label="Note (optional)" value={note} onChange={setNote} maxLength={MAX_NOTE_LENGTH} />
    </Form>
  )
}

export function StepDialog({ step, onClose }: { step: PropStep | null; onClose: () => void }) {
  const { workspace, savePropFirms, calendarDay } = useAccount()
  const book = workspace.propFirms
  const [title, setTitle] = useState(step?.title ?? '')
  const [metric, setMetric] = useState<PropMetric>(step?.metric ?? 'funded')
  const [target, setTarget] = useState(step?.target ? plain(step.target) : '')
  const [dueOn, setDueOn] = useState(step?.dueOn ?? '')
  const [doneOn, setDoneOn] = useState(step?.doneOn ?? '')
  const manual = metric === 'manual'
  const next: PropStep = {
    id: step?.id ?? newId(),
    title: title.trim(),
    metric,
    target: manual ? 0 : required(target),
    dueOn: dueOn || null,
    doneOn: manual ? doneOn || null : null,
  }
  return (
    <Form
      title={step ? 'Edit step' : 'Add step'}
      problem={propStepProblem(next) ?? (next.doneOn && next.doneOn > calendarDay ? 'The date is in the future.' : null)}
      saveLabel={step ? 'Save changes' : 'Add step'}
      onSave={() =>
        savePropFirms({
          ...book,
          steps: step ? book.steps.map((item) => (item.id === step.id ? next : item)) : [...book.steps, next],
        })
      }
      onClose={onClose}
      onDelete={step ? () => savePropFirms({ ...book, steps: book.steps.filter((item) => item.id !== step.id) }) : undefined}
      deleteWarning="The step leaves your roadmap. Accounts and money stay as they are."
    >
      <Text label="Name" value={title} onChange={setTitle} maxLength={MAX_NAME_LENGTH} autoFocus={!step} placeholder="First payout" />
      <Select label="How it is measured" value={metric} onChange={setMetric} options={Object.entries(METRIC_LABEL) as [PropMetric, string][]} />
      <div className={pair}>
        {manual ? (
          <DateField label="Done on" value={doneOn} onChange={setDoneOn} max={calendarDay} hint="Leave empty until you do it" />
        ) : (
          <Text label={metric === 'funded' ? 'Number of accounts' : 'Goal (USD)'} value={target} onChange={setTarget} money />
        )}
        <DateField label="Goal date (optional)" value={dueOn} onChange={setDueOn} />
      </div>
    </Form>
  )
}
