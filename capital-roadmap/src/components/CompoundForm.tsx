import { useState, type FormEvent } from 'react'
import { RotateCcw } from 'lucide-react'
import { COMPOUND_2027 } from '../domain/compound'
import { DEFAULT_COMPOUND } from '../domain/defaults'
import type { CompoundSettings } from '../domain/types'
import { validateCompound } from '../domain/validation'
import { usd } from '../lib/format'
import { useAccount } from '../state/account'
import { NumberField } from './NumberField'
import { Button, Card, Field } from './ui'

/** The four numbers the whole compound table is calculated from. */
export function CompoundForm() {
  const { workspace, ledger, updateSettings } = useAccount()
  const current = workspace.settings.compound
  const [draft, setDraft] = useState<CompoundSettings>(current)
  const [base, setBase] = useState(current)
  const [saved, setSaved] = useState(false)
  if (base !== current) {
    setBase(current)
    setDraft(current)
  }
  const errors = validateCompound(draft)
  const same = (a: CompoundSettings, b: CompoundSettings) =>
    (Object.keys(DEFAULT_COMPOUND) as (keyof CompoundSettings)[]).every((key) => a[key] === b[key])
  const dirty = !same(draft, current)
  const set = (patch: Partial<CompoundSettings>) => {
    setSaved(false)
    setDraft({ ...draft, ...patch })
  }
  const field = (key: 'startBalance' | 'dailyPct' | 'reinvestPct') => ({
    value: draft[key],
    onChange: (value: number) => set({ [key]: value }),
    error: errors[key],
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!dirty || Object.keys(errors).length) return
    updateSettings({ ...workspace.settings, compound: draft })
    setSaved(true)
  }

  return (
    <Card title="Edit your compound" subtitle="The table, the chart and the daily compound target follow these values">
      <form onSubmit={submit} noValidate>
        <div className="grid gap-4 min-[440px]:grid-cols-2 lg:grid-cols-4">
          <NumberField label="Starting capital" prefix="$" {...field('startBalance')} />
          <NumberField label="Gain per trading day" suffix="%" {...field('dailyPct')} />
          <NumberField label="Reinvested" suffix="%" {...field('reinvestPct')} />
          <Field label="Starts on" error={errors.startDate}>
            {(props) => (
              <input
                {...props}
                type="date"
                min={COMPOUND_2027.startDate}
                max={COMPOUND_2027.endDate}
                value={draft.startDate}
                onChange={(event) => set({ startDate: event.target.value })}
                className="control"
              />
            )}
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={!dirty || Object.keys(errors).length > 0}>
            Save compound
          </Button>
          <Button disabled={!dirty} onClick={() => setDraft(current)}>
            Discard changes
          </Button>
          {draft.startBalance !== ledger.startingBalance && (
            <Button variant="ghost" onClick={() => set({ startBalance: ledger.startingBalance })}>
              Use my starting balance, {usd(ledger.startingBalance)}
            </Button>
          )}
          {!same(draft, DEFAULT_COMPOUND) && (
            <Button variant="ghost" onClick={() => set(DEFAULT_COMPOUND)}>
              <RotateCcw size={15} aria-hidden /> Original table
            </Button>
          )}
          <span role="status" className="text-sm text-up">
            {saved && !dirty ? 'Compound saved' : ''}
          </span>
        </div>
      </form>
    </Card>
  )
}
