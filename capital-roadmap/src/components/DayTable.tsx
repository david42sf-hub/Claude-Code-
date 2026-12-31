import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { formatDate, longDate } from '../domain/dates'
import type { LedgerDay } from '../domain/ledger'
import { cents, percentOf } from '../domain/money'
import { riskStatus } from '../domain/risk'
import { changeOf, percent, shareOf, signedUsd, usd } from '../lib/format'
import { useAccount } from '../state/account'
import { useRecordDialog } from './RecordDialog'
import { Amount, Button, ConfirmDialog, DataTable, IconButton, Signed } from './ui'

const PAGE = 25

/** Every recorded day against the targets of the level it was traded with. */
export function DayTable({ days }: { days: LedgerDay[] }) {
  const { deleteRecord } = useAccount()
  const openRecord = useRecordDialog()
  const [toDelete, setToDelete] = useState<LedgerDay | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const newestFirst = days.toReversed()

  return (
    <>
      <DataTable
        caption="Daily results"
        rows={newestFirst.slice(0, limit)}
        rowKey={(day) => day.date}
        pinLast
        columns={[
          {
            header: 'Date',
            cell: (day) => (
              <span className="block">
                {formatDate(day.date, { month: 'short', day: 'numeric', year: 'numeric' })}
                {day.record.note && (
                  <span className="block max-w-44 truncate text-[13px] text-faint" title={day.record.note}>
                    {day.record.note}
                  </span>
                )}
              </span>
            ),
          },
          {
            header: 'P&L',
            cell: (day) => (
              <Amount below pct={changeOf(day.grossPnl, day.opening)}>
                <Signed value={day.grossPnl}>
                  <span className="font-semibold">{signedUsd(day.grossPnl)}</span>
                </Signed>
              </Amount>
            ),
          },
          { header: 'Level', cell: (day) => day.level.id },
          { header: 'Target', cell: (day) => <Amount below pct={shareOf(day.targets.grossProfit, day.opening)}>{usd(day.targets.grossProfit)}</Amount> },
          {
            header: 'Difference',
            cell: (day) => (
              <Amount below pct={changeOf(day.grossPnl - day.targets.grossProfit, day.opening)}>
                {signedUsd(cents(day.grossPnl - day.targets.grossProfit))}
              </Amount>
            ),
          },
          {
            header: '% of target',
            cell: (day) => percent(percentOf(day.grossPnl, day.targets.grossProfit), 0),
          },
          { header: 'Withdrawn', cell: (day) => <Amount below pct={shareOf(day.withdrawal, day.opening)}>{usd(day.withdrawal)}</Amount> },
          { header: 'Reinvested', cell: (day) => <Amount below pct={shareOf(day.reinvestment, day.opening)}>{usd(day.reinvestment)}</Amount> },
          { header: 'Balance', cell: (day) => <Amount below pct={changeOf(day.closing - day.opening, day.opening)}>{usd(day.closing)}</Amount> },
          { header: 'Max loss', cell: (day) => <Amount below pct={shareOf(-day.targets.maxLoss, day.opening)}>{usd(-day.targets.maxLoss)}</Amount> },
          {
            header: 'Risk left',
            cell: (day) => {
              const risk = riskStatus(day.grossPnl, day.targets.maxLoss)
              return risk.state === 'breached' ? (
                <span className="text-down">Breached</span>
              ) : (
                <span className={risk.state === 'warning' || risk.state === 'critical' ? 'text-warn' : ''}>
                  <Amount below pct={shareOf(risk.remaining, day.opening)}>{usd(risk.remaining)}</Amount>
                </span>
              )
            },
          },
          {
            header: 'Actions',
            cell: (day) => (
              <span className="-my-1.5 inline-flex">
                <IconButton
                  label={`Edit ${longDate(day.date)}`}
                  onClick={() => openRecord({ date: day.date })}
                >
                  <Pencil size={15} />
                </IconButton>
                <IconButton label={`Delete ${longDate(day.date)}`} onClick={() => setToDelete(day)}>
                  <Trash2 size={15} />
                </IconButton>
              </span>
            ),
          },
        ]}
      />
      <p className="mt-4 text-sm text-faint">
        Percentages under each amount compare it with the balance the day opened with.
      </p>
      {newestFirst.length > limit && (
        <div className="mt-4 flex items-center justify-center gap-4 text-sm text-muted">
          <span>
            Showing {limit} of {newestFirst.length} days
          </span>
          <Button onClick={() => setLimit(limit + PAGE * 2)}>Show more</Button>
        </div>
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this result?"
          confirmLabel="Delete result"
          onConfirm={() => deleteRecord(toDelete.record.id)}
          onClose={() => setToDelete(null)}
        >
          {longDate(toDelete.date)}, {signedUsd(toDelete.grossPnl)}. Every later balance and level is
          recalculated.
        </ConfirmDialog>
      )}
    </>
  )
}
