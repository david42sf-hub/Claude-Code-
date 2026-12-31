import { CircleCheck, OctagonX, ShieldAlert, TriangleAlert } from 'lucide-react'
import type { Session } from '../domain/ledger'
import { RISK_CRITICAL_PCT, RISK_WARNING_PCT, riskStatus, type RiskState } from '../domain/risk'
import { percent, shareOf, usd } from '../lib/format'
import { Amount, Badge, Card, Meter, Notice, Row, type Tone } from './ui'

const STATES: Record<RiskState, { label: string; tone: Tone; icon: typeof CircleCheck }> = {
  clear: { label: 'No loss today', tone: 'up', icon: CircleCheck },
  normal: { label: 'Within limit', tone: 'default', icon: CircleCheck },
  warning: { label: 'Warning', tone: 'warn', icon: TriangleAlert },
  critical: { label: 'Critical', tone: 'down', icon: ShieldAlert },
  breached: { label: 'Limit breached', tone: 'down', icon: OctagonX },
}

export function RiskBadge({ state }: { state: RiskState }) {
  const { label, tone, icon: Icon } = STATES[state]
  return (
    <Badge tone={tone}>
      <Icon size={13} aria-hidden />
      {label}
    </Badge>
  )
}

export function RiskPanel({
  session,
  multiplier,
  capital,
  showMethod = false,
}: {
  session: Session
  multiplier: number
  /** Balance the day opened with. */
  capital: number
  /** Spells out how usage is calculated. */
  showMethod?: boolean
}) {
  const { targets, day } = session
  const risk = riskStatus(day?.grossPnl ?? 0, targets.maxLoss)
  const tone: Tone = risk.state === 'warning' ? 'warn' : risk.loss > 0 && risk.state !== 'normal' ? 'down' : 'default'
  return (
    <Card title="Daily risk" subtitle={`Level ${session.level.id} loss ceiling`} action={<RiskBadge state={risk.state} />}>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">Remaining loss capacity</p>
          <p className={`mt-1 text-3xl font-semibold tracking-tight ${risk.state === 'breached' ? 'text-down' : ''}`}>
            {usd(risk.remaining)}
          </p>
          <p className="mt-0.5 text-sm text-faint">{shareOf(risk.remaining, capital)} of the balance</p>
        </div>
        <div className="text-right">
          <p className="text-sm text-muted">Maximum daily loss</p>
          <p className="mt-1 text-xl font-semibold tracking-tight">{usd(-risk.limit)}</p>
          <p className="mt-0.5 text-sm text-faint">{shareOf(risk.limit, capital)} of the balance</p>
        </div>
      </div>
      <Meter
        label="Daily loss limit used"
        value={risk.consumedPct}
        tone={tone}
        marks={[RISK_WARNING_PCT, RISK_CRITICAL_PCT]}
        className="mt-4 h-2.5"
      />
      <p className="mt-2 text-sm text-muted">{percent(risk.consumedPct)} of the limit used</p>

      {risk.state === 'breached' && (
        <div className="mt-4">
          <Notice tone="down" icon={<OctagonX size={17} />}>
            The daily loss limit is reached{risk.excess > 0 && ` and exceeded by ${usd(risk.excess)}`}.
            Your trading level does not change.
          </Notice>
        </div>
      )}
      {(risk.state === 'warning' || risk.state === 'critical') && (
        <div className="mt-4">
          <Notice
            tone={risk.state === 'critical' ? 'down' : 'warn'}
            icon={risk.state === 'critical' ? <ShieldAlert size={17} /> : <TriangleAlert size={17} />}
          >
            {risk.state === 'critical'
              ? `Over ${RISK_CRITICAL_PCT}% of today's limit is used. `
              : `Over ${RISK_WARNING_PCT}% of today's limit is used. `}
            {usd(risk.remaining)} left before the ceiling.
          </Notice>
        </div>
      )}

      <dl className="mt-4 border-t pt-1">
        <Row label="Realized result today" value={
            day ? <Amount pct={shareOf(day.grossPnl, capital)}>{usd(day.grossPnl)}</Amount> : 'Not recorded'
          } />
        <Row label="Loss counted against the limit" value={<Amount pct={shareOf(risk.loss, capital)}>{usd(risk.loss)}</Amount>} />
        <Row
          label={multiplier === 1 ? 'Limit, one gross profit' : `Gross profit target × ${multiplier}`}
          value={
            multiplier === 1
              ? usd(targets.maxLoss)
              : `${usd(targets.grossProfit)} × ${multiplier} = ${usd(targets.maxLoss)}`
          }
        />
      </dl>
      {showMethod && (
        <p className="mt-4 text-sm text-faint">
          Usage is the day's realized net loss ÷ limit, using the result you record; open positions
          are not included. A profit uses no capacity and does not raise the limit. This is a
          ceiling, not a target.
        </p>
      )}
    </Card>
  )
}
