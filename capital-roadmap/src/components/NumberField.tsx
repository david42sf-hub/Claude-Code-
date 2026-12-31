import { useState } from 'react'
import { parseMoney } from '../domain/money'
import { Field } from './ui'

/** Emits NaN while the text is not a number, so callers can flag it instead of guessing. */
export function NumberField({
  label,
  value,
  onChange,
  prefix,
  suffix,
  error,
  hint,
  disabled,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  prefix?: string
  suffix?: string
  error?: string | null
  hint?: string
  disabled?: boolean
}) {
  const show = (number: number) =>
    Number.isNaN(number)
      ? ''
      : number.toLocaleString('en-US', {
          minimumFractionDigits: prefix === '$' && !Number.isInteger(number) ? 2 : 0,
        })
  const [text, setText] = useState(() => show(value))
  const [emitted, setEmitted] = useState(value)
  // The value was changed from outside (a reset or preset): follow it.
  if (!Object.is(value, emitted)) {
    setEmitted(value)
    setText(show(value))
  }
  return (
    <Field label={label} error={error} hint={hint}>
      {(props) => (
        <div className="relative">
          {prefix && (
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-faint">
              {prefix}
            </span>
          )}
          <input
            {...props}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            disabled={disabled}
            value={text}
            onChange={(event) => {
              const next = parseMoney(event.target.value) ?? Number.NaN
              setText(event.target.value)
              setEmitted(next)
              onChange(next)
            }}
            onBlur={() => {
              if (!Number.isNaN(emitted)) setText(show(emitted))
            }}
            className={`control disabled:opacity-50 ${prefix ? 'pl-7' : ''} ${suffix ? 'pr-14' : ''}`}
          />
          {suffix && (
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-faint">
              {suffix}
            </span>
          )}
        </div>
      )}
    </Field>
  )
}
