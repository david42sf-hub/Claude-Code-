import { createContext, useContext, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { longDate } from '../domain/dates'
import { buildLedger, levelForSession } from '../domain/ledger'
import { withdrawalPct } from '../domain/levels'
import { cents, parseMoney, percentOf } from '../domain/money'
import { riskStatus } from '../domain/risk'
import type { DailyRecord, ISODate } from '../domain/types'
import { MAX_NOTE_LENGTH, recordProblem } from '../domain/validation'
import { changeOf, percent, signedUsd, usd } from '../lib/format'
import { useAccount } from '../state/account'
import { RiskBadge } from './RiskPanel'
import { Amount, Button, Dialog, Field, Notice, Row, pnlTone } from './ui'

type Open = (options?: { date?: ISODate }) => void
const RecordDialogContext = createContext<Open>(() => {})

/** Opens the daily result form; an existing date opens in edit mode. */
export const useRecordDialog = () => useContext(RecordDialogContext)

export function RecordDialogProvider({ children }: { children: ReactNode }) {
  const [date, setDate] = useState<ISODate | null>(null)
  const { calendarDay } = useAccount()
  return (
    <RecordDialogContext value={(options) => setDate(options?.date ?? calendarDay)}>
      {children}
      {date && <RecordDialog key={date} initialDate={date} onClose={() => setDate(null)} />}
    </RecordDialogContext>
  )
}

const plain = (value: number) => (value ? String(value) : '')

function RecordDialog({ initialDate, onClose }: { initialDate: ISODate; onClose: () => void }) {
  const { workspace, calendarDay, saveRecord } = useAccount()
  const { settings } = workspace
  const recordOn = (day: ISODate) => workspace.records.find((item) => item.date === day) ?? null
  const original = recordOn(initialDate)

  const [date, setDate] = useState(initialDate)
  const [isLoss, setIsLoss] = useState((original?.grossPnl ?? 0) < 0)
  const [amount, setAmount] = useState(original ? String(Math.abs(original.grossPnl)) : '')
  // null = follow the plan; a value = what was actually withdrawn.
  const [withdrawalText, setWithdrawalText] = useState<string | null>(
    original && original.grossPnl > 0 ? String(original.withdrawal) : null,
  )
  const [reinvestmentText, setReinvestmentText] = useState<string | null>(null)
  const [note, setNote] = useState(original?.note ?? '')
  const [submitted, setSubmitted] = useState(false)

  const typed = parseMoney(amount)
  const pnl = typed === null ? null : isLoss ? -Math.abs(typed) : Math.abs(typed)
  const profit = Math.max(0, pnl ?? 0)
  // The share of the level that day was traded with, so not counting this result itself.
  const plannedPct = useMemo(() => {
    const others = workspace.records.filter((item) => item.id !== original?.id)
    return withdrawalPct(levelForSession(buildLedger({ ...workspace, records: others }), date))
  }, [workspace, original?.id, date])
  const planned = cents((profit * plannedPct) / 100)
  const withdrawal =
    profit === 0
      ? 0
      : reinvestmentText !== null
        ? cents(profit - (parseMoney(reinvestmentText) ?? Number.NaN))
        : withdrawalText !== null
          ? (parseMoney(withdrawalText || '0') ?? Number.NaN)
          : planned

  const clash = date !== original?.date && recordOn(date) !== null
  const dateError = !date
    ? 'Enter a date.'
    : date > calendarDay
      ? 'The date is in the future.'
      : clash
        ? `${longDate(date)} already has a result.`
        : null
  const amountError = typed === null ? 'Enter an amount, for example 1200.' : null
  const candidate: DailyRecord = {
    id: original?.id ?? '',
    date,
    grossPnl: pnl ?? 0,
    withdrawal,
    note: note.trim(),
  }
  const withdrawalError =
    profit > 0 && (Number.isNaN(withdrawal) || withdrawal < 0)
      ? reinvestmentText !== null
        ? 'Enter an amount between zero and the profit.'
        : 'Enter an amount of zero or more.'
      : null

  const preview = useMemo(() => {
    if (dateError || amountError || withdrawalError) return null
    const others = workspace.records.filter((item) => item.id !== candidate.id)
    return buildLedger({ ...workspace, records: [...others, candidate] }).byDate.get(date) ?? null
  }, [workspace, date, pnl, withdrawal, dateError, amountError, withdrawalError])

  const beforeStart = !dateError && settings.startDate !== null && date < settings.startDate
  const overdrawn = preview !== null && preview.withdrawal > 0 && preview.closing < 0
  const show = (error: string | null, touched: boolean) => (submitted || touched ? error : null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (dateError || amountError || withdrawalError || overdrawn || recordProblem(candidate)) return
    saveRecord({ ...candidate, id: original?.id ?? crypto.randomUUID() })
    onClose()
  }

  return (
    <Dialog title={original ? 'Edit daily result' : 'Record daily result'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <Field label="Trading date" error={show(dateError, date !== initialDate)}>
          {(props) => (
            <input
              {...props}
              type="date"
              max={calendarDay}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="control"
            />
          )}
        </Field>

        <div className="grid grid-cols-[auto_1fr] items-start gap-3">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-muted">Result</legend>
            <div className="flex rounded-md border border-line-strong p-0.5">
              {[
                { value: false, label: 'Profit', on: 'bg-up-mark/20 text-up' },
                { value: true, label: 'Loss', on: 'bg-down-mark/20 text-down' },
              ].map((option) => (
                <label
                  key={option.label}
                  className={`flex h-[38px] cursor-pointer items-center rounded px-3.5 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-up sm:h-[34px] ${isLoss === option.value ? option.on : 'text-muted'}`}
                >
                  <input
                    type="radio"
                    name="sign"
                    className="sr-only"
                    checked={isLoss === option.value}
                    onChange={() => setIsLoss(option.value)}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Gross profit or loss (USD)" error={show(amountError, amount !== '')}>
            {(props) => (
              <input
                {...props}
                autoFocus
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={amount}
                onChange={(event) => {
                  const text = event.target.value
                  // Typing a minus sign is a loss, whatever the toggle says.
                  if (/^\s*[-−(]/.test(text)) setIsLoss(true)
                  setAmount(text.replace(/^\s*[-−]/, ''))
                }}
                className="control"
              />
            )}
          </Field>
        </div>

        {isLoss ? (
          <p className="text-sm text-faint">
            A losing day has no withdrawal and does not count as reinvestment.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field
              label="Withdrawal"
              error={reinvestmentText === null ? withdrawalError : null}
              hint={profit > 0 ? `Plan ${percent(plannedPct)}: ${usd(planned)}` : undefined}
            >
              {(props) => (
                <input
                  {...props}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={
                    reinvestmentText === null && withdrawalText !== null
                      ? withdrawalText
                      : Number.isNaN(withdrawal)
                        ? ''
                        : plain(withdrawal)
                  }
                  onChange={(event) => {
                    setWithdrawalText(event.target.value)
                    setReinvestmentText(null)
                  }}
                  className="control"
                />
              )}
            </Field>
            <Field
              label="Reinvestment"
              error={reinvestmentText !== null ? withdrawalError : null}
              hint={profit > 0 ? 'Profit kept in the account' : undefined}
            >
              {(props) => (
                <input
                  {...props}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={
                    reinvestmentText ??
                    (Number.isNaN(withdrawal) ? '' : plain(Math.max(0, cents(profit - withdrawal))))
                  }
                  onChange={(event) => {
                    setReinvestmentText(event.target.value)
                    setWithdrawalText(null)
                  }}
                  className="control"
                />
              )}
            </Field>
          </div>
        )}

        <Field label="Note (optional)">
          {(props) => (
            <input
              {...props}
              type="text"
              maxLength={MAX_NOTE_LENGTH}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="control"
            />
          )}
        </Field>

        {beforeStart && (
          <Notice tone="warn">
            Your plan starts {longDate(settings.startDate!)}. This result is saved, but it is not counted
            in the balance, totals or targets.
          </Notice>
        )}
        {preview && (
          <dl className="rounded-md bg-well px-4 py-2" aria-live="polite">
            <Row label="Opening balance" value={usd(preview.opening)} />
            <Row label="Result on that balance" value={changeOf(preview.grossPnl, preview.opening)} tone={pnlTone(preview.grossPnl)} />
            <Row label="Closing balance" value={
                <Amount pct={changeOf(preview.closing - preview.opening, preview.opening)}>
                  {usd(preview.closing)}
                </Amount>
              } />
            <Row
              label={`Versus Level ${preview.level.id} target of ${usd(preview.targets.grossProfit)}`}
              value={`${signedUsd(cents(preview.grossPnl - preview.targets.grossProfit))} (${percent(percentOf(preview.grossPnl, preview.targets.grossProfit), 0)})`}
              tone={pnlTone(preview.grossPnl - preview.targets.grossProfit)}
            />
            {preview.loss > 0 && (
              <Row
                label={`Loss limit ${usd(-preview.targets.maxLoss)}`}
                value={<RiskBadge state={riskStatus(preview.grossPnl, preview.targets.maxLoss).state} />}
              />
            )}
          </dl>
        )}
        {preview && preview.withdrawal > profit && !overdrawn && (
          <Notice tone="warn">
            This withdrawal is larger than the day's profit, so {usd(cents(preview.withdrawal - profit))}{' '}
            comes out of your capital.
          </Notice>
        )}
        {overdrawn && (
          <Notice tone="down">The withdrawal is larger than the balance of the account.</Notice>
        )}

        <div className="mt-1 flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">
            {original ? 'Save changes' : 'Save result'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
