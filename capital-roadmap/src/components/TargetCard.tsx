import { percentOf } from '../domain/money'
import { changeOf, percent, shareOf, signedUsd, usd } from '../lib/format'
import { Meter, pnlTone, toneText } from './ui'

/** Actual result against its target, with the share achieved. */
export function TargetLine({
  label,
  actual,
  target,
  hint,
  tone = 'up',
  signed = false,
  capital,
}: {
  label: string
  actual: number
  target: number
  hint?: string
  tone?: 'up' | 'out'
  signed?: boolean
  /** Balance the amounts are compared with, to show both as a share of it. */
  capital?: number
}) {
  const pct = percentOf(actual, target)
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted">{label}</span>
        <span className="text-sm text-muted tabular-nums">{percent(pct, 0)} of target</span>
      </div>
      <p className="mt-1 mb-2.5 flex flex-wrap items-baseline gap-x-2">
        <span className={`text-xl font-semibold tracking-tight ${signed ? toneText[pnlTone(actual)] : ''}`}>
          {signed ? signedUsd(actual) : usd(actual)}
        </span>
        {capital !== undefined && (
          <span className="text-sm font-medium text-muted">
            {signed ? changeOf(actual, capital) : shareOf(actual, capital)}
          </span>
        )}
        <span className="text-sm text-faint">
          of {usd(target)}
          {capital !== undefined && ` (${shareOf(target, capital)})`}
        </span>
      </p>
      <Meter label={`${label}: share of target`} value={pct} tone={tone} />
      {hint && <p className="mt-2 text-sm text-faint">{hint}</p>}
    </div>
  )
}
