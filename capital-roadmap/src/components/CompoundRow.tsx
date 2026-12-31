import { useMemo } from 'react'
import { compoundTargets } from '../domain/dayPlan'
import type { ISODate } from '../domain/types'
import { percent, usd } from '../lib/format'
import { useAccount } from '../state/account'
import { Amount, Row } from './ui'

/** The day's compound target beside the account's own. It never counts as the target. */
export function CompoundRow({ date }: { date: ISODate }) {
  const { settings } = useAccount().workspace
  const target = useMemo(() => compoundTargets(settings), [settings]).get(date)
  if (target === undefined) return null
  return (
    <Row
      label="Compound target, for reference"
      value={<Amount pct={percent(settings.compound.dailyPct)}>{usd(target)}</Amount>}
    />
  )
}
