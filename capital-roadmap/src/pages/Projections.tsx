import { RotateCcw, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { ChartCard } from '../components/charts/ChartCard'
import { COLORS, TrendChart } from '../components/charts/charts'
import { NumberField } from '../components/NumberField'
import { Amount, Button, Card, DataTable, Notice, PageHeader, ProjectionBadge, Stat } from '../components/ui'
import { sharedReinvestPct, targetsFor, withdrawalPct, withReinvestPct } from '../domain/levels'
import { paceFromHistory, simulate, type Scenario, type Simulation } from '../domain/projection'
import type { Settings } from '../domain/types'
import { changeOf, percent, plural, shareOf, usd, usdRound } from '../lib/format'
import { useAccount } from '../state/account'

export interface ProjectionInputs {
  startingCapital: number
  annualDays: number
  profitPerTrade: number
  /** One share for every level; NaN while the levels keep their own. */
  withdrawalPct: number
  daysPerWeek: number
  scenario: Scenario
}

/** Only what the user changed; everything else follows Settings. */
export type ProjectionDraft = Partial<ProjectionInputs>

const DEFAULT_SCENARIO: Scenario = { winRate: 65, winPct: 80, lossPct: 50 }

export function Projections({
  draft,
  onChange,
}: {
  draft: ProjectionDraft
  onChange: (draft: ProjectionDraft) => void
}) {
  const { ledger, workspace } = useAccount()
  const { settings } = workspace
  const shared = sharedReinvestPct(settings.levels)
  const byLevel = shared === null && draft.withdrawalPct === undefined
  const inputs: ProjectionInputs = {
    startingCapital: settings.startingBalance,
    annualDays: settings.tradingDaysPerYear,
    profitPerTrade: settings.profitPerTradePerMini,
    withdrawalPct: shared === null ? Number.NaN : withdrawalPct({ reinvestPct: shared }),
    daysPerWeek: settings.tradingDaysPerWeek,
    scenario: DEFAULT_SCENARIO,
    ...draft,
  }
  const set = (patch: ProjectionDraft) => onChange({ ...draft, ...patch })
  const setScenario = (patch: Partial<Scenario>) =>
    set({ scenario: { ...inputs.scenario, ...patch } })

  const outside = (value: number, min: number, max: number, whole = false) =>
    !(value >= min && value <= max) || (whole && !Number.isInteger(value))
  const errors = {
    startingCapital: outside(inputs.startingCapital, 1, 1e8) && 'Enter an amount above zero.',
    annualDays: outside(inputs.annualDays, 1, 366, true) && 'Enter 1 to 366 days.',
    profitPerTrade: outside(inputs.profitPerTrade, 0.01, 1e6) && 'Enter an amount above zero.',
    withdrawalPct: !byLevel && outside(inputs.withdrawalPct, 0, 100) && 'Enter 0 to 100.',
    daysPerWeek: outside(inputs.daysPerWeek, 1, 7, true) && 'Enter 1 to 7 days.',
  }
  const isValid = Object.values(errors).every((error) => !error)

  const assumed: Settings = {
    ...settings,
    startingBalance: inputs.startingCapital,
    profitPerTradePerMini: inputs.profitPerTrade,
    levels: byLevel ? settings.levels : withReinvestPct(settings.levels, 100 - inputs.withdrawalPct),
    tradingDaysPerWeek: inputs.daysPerWeek,
    tradingDaysPerYear: inputs.annualDays,
  }
  const run = (scenario?: Scenario) =>
    simulate({ settings: assumed, startBalance: inputs.startingCapital, days: inputs.annualDays, scenario })
  const plan = isValid ? run() : null
  const alternative = isValid ? run(inputs.scenario) : null
  const pace = paceFromHistory(ledger)

  return (
    <>
      <PageHeader
        title="Projections"
        description="A calculator for the year ahead. It follows your level progression. Results are theoretical, never guaranteed."
      >
        <ProjectionBadge />
      </PageHeader>

      <Card
        title="Assumptions"
        subtitle="Changes here stay in the calculator and don't touch your settings"
        action={
          Object.keys(draft).length > 0 && (
            <Button variant="ghost" onClick={() => onChange({})} className="-my-1 px-3">
              <RotateCcw size={15} aria-hidden /> Reset
            </Button>
          )
        }
      >
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
          <NumberField
            label="Starting capital"
            prefix="$"
            value={inputs.startingCapital}
            onChange={(startingCapital) => set({ startingCapital })}
            error={errors.startingCapital || null}
          />
          <NumberField
            label="Profit per trade, per mini"
            hint="One micro counts as a tenth"
            prefix="$"
            value={inputs.profitPerTrade}
            onChange={(profitPerTrade) => set({ profitPerTrade })}
            error={errors.profitPerTrade || null}
          />
          <NumberField
            label="Withdrawal"
            hint={byLevel ? 'Each level keeps its own' : undefined}
            suffix="%"
            value={inputs.withdrawalPct}
            onChange={(withdrawalPct) => set({ withdrawalPct })}
            error={errors.withdrawalPct || null}
          />
          <NumberField
            label="Trading days a year"
            suffix="days"
            value={inputs.annualDays}
            onChange={(annualDays) => set({ annualDays })}
            error={errors.annualDays || null}
          />
          <NumberField
            label="Trading days a week"
            suffix="days"
            value={inputs.daysPerWeek}
            onChange={(daysPerWeek) => set({ daysPerWeek })}
            error={errors.daysPerWeek || null}
          />
        </div>
        {ledger.balance !== inputs.startingCapital && (
          <button
            type="button"
            onClick={() => set({ startingCapital: ledger.balance })}
            className="mt-3 h-9 text-sm font-medium text-muted underline underline-offset-4 hover:text-ink"
          >
            Start from your current balance, {usd(ledger.balance)}
          </button>
        )}
      </Card>

      {plan && alternative ? (
        <Results
          plan={plan}
          alternative={alternative}
          inputs={inputs}
          settings={assumed}
          setScenario={setScenario}
          usePace={pace ? () => set({ scenario: roundScenario(pace.scenario) }) : null}
        />
      ) : (
        <Notice tone="warn" icon={<TriangleAlert size={17} />}>
          Correct the highlighted assumptions to see the projection.
        </Notice>
      )}
    </>
  )
}

const roundScenario = ({ winRate, winPct, lossPct }: Scenario): Scenario => ({
  winRate: Math.round(winRate),
  winPct: Math.round(Math.min(200, winPct)),
  lossPct: Math.round(Math.min(100, lossPct)),
})

function Slider({
  label,
  hint,
  value,
  max,
  onChange,
}: {
  label: string
  hint: string
  value: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-muted">{label}</span>
        <span className="text-lg font-semibold">{value}%</span>
      </span>
      <input
        type="range"
        min={0}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 h-6 w-full accent-up-mark"
      />
      <span className="mt-1 block text-sm text-faint">{hint}</span>
    </label>
  )
}

function Results({
  plan,
  alternative,
  inputs,
  settings,
  setScenario,
  usePace,
}: {
  plan: Simulation
  alternative: Simulation
  inputs: ProjectionInputs
  settings: Settings
  setScenario: (patch: Partial<Scenario>) => void
  usePace: (() => void) | null
}) {
  const { scenario, startingCapital } = inputs
  const grown = (balance: number) => changeOf(balance - startingCapital, startingCapital)
  const rows = plan.points.map((point, index) => ({
    x: String(point.day),
    plan: point.balance,
    planPct: grown(point.balance),
    scenario: alternative.points[index]!.balance,
    scenarioPct: grown(alternative.points[index]!.balance),
  }))
  const duration = (day: number | null) => {
    if (day === null) return 'Not reached'
    if (day === 0) return 'At the start'
    return (
      <>
        Day {day.toLocaleString('en-US')}
        <span className="hidden sm:inline"> ({plural(Math.ceil(day / inputs.daysPerWeek), 'week')})</span>
      </>
    )
  }
  const firstLevel = settings.levels.find((l) => l.id === plan.points[0]!.levelId)!
  const firstTargets = targetsFor(firstLevel, settings)
  const winShare = scenario.winRate / 100
  const keptPerDay =
    winShare * firstTargets.grossProfit * (scenario.winPct / 100) * (firstLevel.reinvestPct / 100) -
    (1 - winShare) * firstTargets.maxLoss * (scenario.lossPct / 100)

  const compare: { label: string; pick: (sim: Simulation) => ReactNode }[] = [
    { label: 'Final account balance', pick: (sim) => <Amount below pct={grown(sim.final.balance)}>{usdRound(sim.final.balance)}</Amount> },
    { label: 'Total withdrawals', pick: (sim) => <Amount below pct={shareOf(sim.final.withdrawals, startingCapital)}>{usdRound(sim.final.withdrawals)}</Amount> },
    { label: 'Total profit before withdrawals', pick: (sim) => <Amount below pct={changeOf(sim.final.profit, startingCapital)}>{usdRound(sim.final.profit)}</Amount> },
    { label: 'Total accumulated wealth', pick: (sim) => <Amount below pct={grown(sim.wealth)}>{usdRound(sim.wealth)}</Amount> },
    { label: 'Winning and losing days', pick: (sim) => <Amount below pct={`${shareOf(sim.winningDays, sim.winningDays + sim.losingDays, 0)} winning`}>{`${sim.winningDays} / ${sim.losingDays}`}</Amount> },
    ...plan.milestones.slice(1).map((milestone, index) => ({
      label: `Reaches ${usd(milestone.amount)}`,
      pick: (sim: Simulation) => duration(sim.milestones[index + 1]!.day),
    })),
  ]

  return (
    <>
      <Card
        projection
        title={`If every one of ${plural(inputs.annualDays, 'trading day')} met its target`}
        subtitle="The full plan with no losing days. Treat it as a ceiling, not a forecast."
      >
        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-4">
          <Stat size="lg" label="Projected final balance" value={usdRound(plan.final.balance)} hint={`${grown(plan.final.balance)} on starting capital`} />
          <Stat size="lg" label="Projected withdrawals" value={usdRound(plan.final.withdrawals)} hint={`${shareOf(plan.final.withdrawals, startingCapital)} of starting capital`} />
          <Stat size="lg" label="Projected gross profit" value={usdRound(plan.final.profit)} hint={`${changeOf(plan.final.profit, startingCapital)} on starting capital`} />
          <Stat
            size="lg"
            label="Projected total wealth"
            value={usdRound(plan.wealth)}
            hint={`${grown(plan.wealth)}, final balance + withdrawals`}
          />
        </dl>
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t pt-5 lg:grid-cols-4">
          {plan.milestones.slice(1).map((milestone) => (
            <Stat
              key={milestone.amount}
              label={`To reach ${usd(milestone.amount)}`}
              value={
                milestone.day === null
                  ? 'Not reached'
                  : milestone.day === 0
                    ? 'At the start'
                    : plural(milestone.day, 'trading day')
              }
              hint={
                milestone.day
                  ? `${grown(milestone.amount)}, about ${plural(Math.ceil(milestone.day / inputs.daysPerWeek), 'week')}`
                  : undefined
              }
            />
          ))}
        </dl>
      </Card>

      <Card
        projection
        title="Alternative scenario"
        subtitle="Add losing days and partial results to test the plan"
        action={
          usePace && (
            <Button onClick={usePace} className="-my-1">
              Use my recorded pace
            </Button>
          )
        }
      >
        <div className="grid gap-6 md:grid-cols-3">
          <Slider
            label="Winning days"
            hint={`${percent(100 - scenario.winRate)} of days end in a loss`}
            value={scenario.winRate}
            max={100}
            onChange={(winRate) => setScenario({ winRate })}
          />
          <Slider
            label="Average winning day"
            hint={`${usdRound((firstTargets.grossProfit * scenario.winPct) / 100)} of the ${usd(firstTargets.grossProfit)} target at the first level`}
            value={scenario.winPct}
            max={200}
            onChange={(winPct) => setScenario({ winPct })}
          />
          <Slider
            label="Average losing day"
            hint={`${usdRound((-firstTargets.maxLoss * scenario.lossPct) / 100)} against the ${usd(-firstTargets.maxLoss)} ceiling at the first level`}
            value={scenario.lossPct}
            max={100}
            onChange={(lossPct) => setScenario({ lossPct })}
          />
        </div>
        <div className="mt-6">
          {alternative.depletedOn !== null ? (
            <Notice tone="down" icon={<TriangleAlert size={17} />}>
              With these assumptions the account runs out on trading day {alternative.depletedOn}.
            </Notice>
          ) : keptPerDay <= 0 ? (
            <Notice tone="warn" icon={<TriangleAlert size={17} />}>
              The account does not grow with these assumptions: after withdrawing{' '}
              {percent(withdrawalPct(firstLevel))} of each winning day, it changes by{' '}
              {usdRound(keptPerDay)} on an average day at the first level.
            </Notice>
          ) : (
            <Notice>
              After withdrawals the account keeps about {usdRound(keptPerDay)} on an average day at the
              first level. Losing days are spread evenly; real results come in streaks.
            </Notice>
          )}
        </div>
      </Card>

      <ChartCard
        projection
        title="Projected balance"
        subtitle="By trading day, both paths theoretical"
        legend={[
          { key: 'plan', name: 'Every target met', color: COLORS.plan, dashed: true },
          { key: 'scenario', name: 'Alternative scenario', color: COLORS.withdrawn },
        ]}
        rows={rows}
        rowKey={(row) => row.x}
        columns={[
          { header: 'Trading day', cell: (row) => row.x },
          { header: 'Every target met', cell: (row) => <Amount below pct={row.planPct}>{usdRound(row.plan)}</Amount> },
          { header: 'Alternative scenario', cell: (row) => <Amount below pct={row.scenarioPct}>{usdRound(row.scenario)}</Amount> },
        ]}
      >
        <TrendChart
          label="Line chart comparing the full plan with the alternative scenario"
          data={rows}
          series={[
            { key: 'plan', name: 'Every target met', color: COLORS.plan, dashed: true },
            { key: 'scenario', name: 'Alternative scenario', color: COLORS.withdrawn },
          ]}
          formatX={(x) => x}
          formatXLong={(x) => `Trading day ${x}`}
          height={300}
        />
      </ChartCard>

      <Card projection title="Side by side">
        <DataTable
          caption="Full plan compared with the alternative scenario"
          rows={compare}
          rowKey={(row) => row.label}
          columns={[
            { header: 'Result', cell: (row) => row.label, wrap: true },
            { header: 'All targets met', cell: (row) => row.pick(plan) },
            { header: 'Scenario', cell: (row) => row.pick(alternative) },
          ]}
        />
        <p className="mt-4 text-sm text-faint">
          Theoretical figures calculated from the assumptions above. They exclude fees, taxes and
          slippage, and do not predict or guarantee any result.
        </p>
      </Card>
    </>
  )
}
