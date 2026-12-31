import { useState } from 'react'
import { longDate } from '../domain/dates'
import { nextTradingDay } from '../domain/dayPlan'
import { MAX_AMOUNT } from '../domain/validation'
import { plural, usd } from '../lib/format'
import { useAccount } from '../state/account'
import { NumberField } from './NumberField'
import { Button, Card } from './ui'

/** Asks for the opening balance until the first result of the plan is recorded. */
export function StartCard({ startDate }: { startDate: string }) {
  const { workspace, updateSettings, calendarDay } = useAccount()
  const { settings, records } = workspace
  const [value, setValue] = useState(settings.startingBalance)
  const [base, setBase] = useState(settings.startingBalance)
  const [saved, setSaved] = useState(false)
  if (base !== settings.startingBalance) {
    setBase(settings.startingBalance)
    setValue(settings.startingBalance)
  }
  const isValid = Number.isFinite(value) && value > 0 && value <= MAX_AMOUNT
  const earlier = records.filter((record) => record.date < startDate).length

  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="max-w-xl">
          <h2 className="text-lg font-semibold">
            Your plan {calendarDay < startDate ? 'starts' : 'started'} {longDate(startDate)}
          </h2>
          <p className="mt-1 text-muted">
            First trading day: {longDate(nextTradingDay(startDate, settings.tradingDaysPerWeek))}. Enter
            the balance your account has before it. Targets, percentages and dates are calculated from
            it.
          </p>
          {earlier > 0 && (
            <p className="mt-2 text-sm text-faint">
              {plural(earlier, 'earlier result')} kept in your data, not counted in the plan.
            </p>
          )}
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!isValid) return
            updateSettings({ ...settings, startingBalance: value })
            setSaved(true)
          }}
          className="w-full sm:w-auto"
        >
          <div className="flex items-end gap-3">
            <div className="min-w-0 flex-1 sm:w-48">
              <NumberField
                label="Starting balance"
                prefix="$"
                value={value}
                onChange={(next) => {
                  setValue(next)
                  setSaved(false)
                }}
              />
            </div>
            <Button type="submit" variant="primary" disabled={!isValid}>
              Save balance
            </Button>
          </div>
          <p role="status" className={`mt-2 text-sm ${!isValid ? 'text-down' : saved ? 'text-up' : 'text-faint'}`}>
            {!isValid
              ? 'Enter an amount above zero.'
              : saved
                ? `Saved. The plan starts with ${usd(settings.startingBalance)}.`
                : `The plan uses ${usd(settings.startingBalance)} now.`}
          </p>
        </form>
      </div>
    </Card>
  )
}
