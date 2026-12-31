import { useId } from 'react'
import type { ContractUnit } from '../domain/types'

const OPTIONS: [ContractUnit, string][] = [
  ['mini', 'Minis'],
  ['micro', 'Micros'],
]

/** Minis or micros, as two buttons that behave like radio buttons. */
export function UnitField({ value, onChange }: { value: ContractUnit; onChange: (value: ContractUnit) => void }) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium text-muted">Contract</legend>
      <div className="grid grid-cols-2 rounded-md border border-line-strong p-0.5">
        {OPTIONS.map(([unit, label]) => (
          <label
            key={unit}
            className={`flex h-[38px] cursor-pointer items-center justify-center rounded text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-up sm:h-[34px] ${value === unit ? 'bg-up-mark/20 text-up' : 'text-muted'}`}
          >
            <input type="radio" name={name} className="sr-only" checked={value === unit} onChange={() => onChange(unit)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
