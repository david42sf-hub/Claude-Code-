import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { axisUsd, signedUsd, usd } from '../../lib/format'
import type { Series } from './ChartCard'
import { niceScale, type Scale } from './scale'

export const COLORS = {
  balance: 'var(--color-up-mark)',
  up: 'var(--color-up-mark)',
  down: 'var(--color-down-mark)',
  withdrawn: 'var(--color-out-mark)',
  plan: 'var(--color-plan)',
  compound: 'var(--color-compound)',
  results: 'var(--color-results)',
}

const tick = { fill: 'var(--color-faint)', fontSize: 12 }
const HEIGHT = 240

/** Rows are plain objects: an `x` label plus one numeric field per series. An optional
 * `<key>Pct` text is shown beside that series in the tooltip. */
export type ChartRow = { x: string } & Record<string, string | number | null>

interface TooltipEntry {
  dataKey?: unknown
  value?: unknown
  payload?: Record<string, unknown>
}

function ChartTooltip({
  active,
  payload,
  label,
  series,
  formatX,
  signed,
}: {
  active?: boolean
  payload?: readonly TooltipEntry[]
  label?: string | number
  series: Series[]
  formatX: (x: string) => string
  signed?: boolean
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border border-line-strong bg-pop px-3 py-2 text-sm shadow-lg shadow-black/40">
      <p className="mb-1 text-muted">{formatX(String(label))}</p>
      {series.map((item) => {
        const entry = payload.find((candidate) => candidate.dataKey === item.key)
        const value = entry?.value
        const pct = entry?.payload?.[`${item.key}Pct`]
        if (typeof value !== 'number') return null
        return (
          <p key={item.key} className="flex items-center gap-2">
            <span
              className="h-0.5 w-3 shrink-0"
              style={{ background: signed && value < 0 ? COLORS.down : item.color }}
            />
            <span className="font-semibold tabular-nums">{signed ? signedUsd(value) : usd(value)}</span>
            {typeof pct === 'string' && <span className="tabular-nums">{pct}</span>}
            <span className="text-muted">{item.name}</span>
          </p>
        )
      })}
    </div>
  )
}

interface Shared {
  /** Read by screen readers in place of the drawing. */
  label: string
  data: ChartRow[]
  series: Series[]
  formatX: (x: string) => string
  /** Long form for the tooltip. */
  formatXLong?: (x: string) => string
  height?: number
}

const margin = { top: 10, right: 12, bottom: 0, left: 0 }

const numbers = (data: ChartRow[], keys: string[]) =>
  data.flatMap((row) => keys.map((key) => row[key]).filter((value) => typeof value === 'number'))

function frame(formatX: Shared['formatX'], scale: Scale) {
  return [
    <CartesianGrid key="grid" vertical={false} stroke="var(--color-line)" />,
    <XAxis
      key="x"
      dataKey="x"
      tickFormatter={formatX}
      tick={tick}
      tickLine={false}
      axisLine={{ stroke: 'var(--color-line-strong)' }}
      minTickGap={36}
      tickMargin={8}
    />,
    <YAxis
      key="y"
      tickFormatter={axisUsd}
      tick={tick}
      tickLine={false}
      axisLine={false}
      width={62}
      domain={scale.domain}
      ticks={scale.ticks}
      interval={0}
    />,
  ]
}

/** Lines, or areas when the scale starts at zero and the filled height means something. */
export function TrendChart({
  label,
  data,
  series,
  formatX,
  formatXLong = formatX,
  height = HEIGHT,
  area = false,
  stacked = false,
  references = [],
}: Shared & {
  area?: boolean
  stacked?: boolean
  /** Milestones: drawn only when near the plotted values. */
  references?: { value: number; label: string }[]
}) {
  const values = stacked
    ? data.map((row) => numbers([row], series.map((item) => item.key)).reduce((a, b) => a + b, 0))
    : numbers(data, series.map((item) => item.key))
  // Filled areas must start at zero; lines may zoom in on the values.
  const scale = niceScale(area ? Math.min(0, ...values) : Math.min(...values), Math.max(...values))
  const visible = references.filter(
    ({ value }) => value > scale.domain[0] && value <= scale.domain[1],
  )
  const dots = data.length === 1
  return (
    <div role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
        <ComposedChart data={data} margin={margin}>
          {frame(formatX, scale)}
          {visible.map((item) => (
            <ReferenceLine
              key={item.value}
              y={item.value}
              stroke="var(--color-plan)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              label={{
                value: item.label,
                position: 'insideBottomLeft',
                fill: 'var(--color-muted)',
                fontSize: 12,
              }}
            />
          ))}
          <Tooltip
            cursor={{ stroke: 'var(--color-line-strong)' }}
            isAnimationActive={false}
            content={<ChartTooltip series={series} formatX={formatXLong} />}
          />
          {series.map((item) =>
            area ? (
              <Area
                key={item.key}
                dataKey={item.key}
                stackId={stacked ? 'total' : undefined}
                stroke={item.color}
                strokeWidth={2}
                fill={item.color}
                fillOpacity={stacked ? 0.18 : 0.1}
                isAnimationActive={false}
                dot={dots}
                activeDot={{ r: 4, stroke: 'var(--color-surface)', strokeWidth: 2 }}
              />
            ) : (
              <Line
                key={item.key}
                dataKey={item.key}
                stroke={item.color}
                strokeWidth={2}
                strokeDasharray={item.dashed ? '6 4' : undefined}
                strokeLinecap={item.dashed ? 'butt' : 'round'}
                isAnimationActive={false}
                dot={dots}
                activeDot={{ r: 4, stroke: 'var(--color-surface)', strokeWidth: 2 }}
              />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

const SHAPES = ['circle', 'diamond', 'square'] as const

/** Marks a path where its row says `<key>Mark`. Each path has its own shape, besides its colour. */
function PathMark({
  cx,
  cy,
  payload,
  name,
  color,
  shape,
}: {
  cx?: number
  cy?: number
  payload?: Record<string, unknown>
  name: string
  color: string
  shape: (typeof SHAPES)[number]
}) {
  if (cx === undefined || cy === undefined || !payload?.[`${name}Mark`]) return null
  const ring = { fill: color, stroke: 'var(--color-surface)', strokeWidth: 2 }
  if (shape === 'square') return <rect x={cx - 5.5} y={cy - 5.5} width={11} height={11} {...ring} />
  if (shape === 'diamond')
    return <path d={`M${cx},${cy - 7}L${cx + 7},${cy}L${cx},${cy + 7}L${cx - 7},${cy}Z`} {...ring} />
  return <circle cx={cx} cy={cy} r={5.5} {...ring} />
}

/**
 * Paths over the same days, with every level drawn across and named in the right margin,
 * clear of the lines. Marks show the day each path gets to each level.
 */
export function PathsChart({
  label,
  data,
  series,
  formatX,
  formatXLong = formatX,
  height = 380,
  levels = [],
}: Shared & { levels?: { value: number; name: string; shortName: string }[] }) {
  const isWide = window.matchMedia('(min-width: 48rem)').matches
  const values = [...numbers(data, series.map((item) => item.key)), ...levels.map((item) => item.value)]
  const scale = niceScale(Math.min(0, ...values), Math.max(...values))
  // Names need about 15px each: from the top down, skip those that would touch the one above.
  const perDollar = (height - 40) / (scale.domain[1] - scale.domain[0])
  let above = Infinity
  const named = new Set<number>()
  for (const { value } of levels.toReversed()) {
    if ((above - value) * perDollar < 15) continue
    named.add(value)
    above = value
  }
  return (
    <div role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
        <ComposedChart data={data} margin={{ ...margin, right: !levels.length ? margin.right : isWide ? 116 : 42 }}>
          {frame(formatX, scale)}
          {levels.map((item) => (
            <ReferenceLine
              key={item.value}
              y={item.value}
              stroke="var(--color-plan)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              label={
                named.has(item.value)
                  ? {
                      value: isWide ? `${item.name}, ${axisUsd(item.value)}` : item.shortName,
                      position: 'right',
                      offset: 12,
                      fill: 'var(--color-muted)',
                      fontSize: 12,
                    }
                  : undefined
              }
            />
          ))}
          <Tooltip
            cursor={{ stroke: 'var(--color-line-strong)' }}
            isAnimationActive={false}
            content={<ChartTooltip series={series} formatX={formatXLong} />}
          />
          {series.map((item, index) => (
            <Line
              key={item.key}
              dataKey={item.key}
              stroke={item.color}
              strokeWidth={index === 2 ? 3 : 2}
              strokeLinecap="round"
              connectNulls
              isAnimationActive={false}
              dot={<PathMark name={item.key} color={item.color} shape={SHAPES[index]!} />}
              activeDot={{ r: 4, stroke: 'var(--color-surface)', strokeWidth: 2 }}
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Column with a rounded data end and a square baseline, coloured by sign. */
function SignedColumn(props: {
  x?: number
  y?: number
  width?: number
  height?: number
  value?: unknown
}) {
  const { x = 0, y = 0, width = 0, height = 0, value } = props
  const amount = Array.isArray(value) ? Number(value[1]) : Number(value)
  const size = Math.abs(height)
  if (!size || !width) return null
  const top = height < 0 ? y + height : y
  const bottom = top + size
  const r = Math.min(4, size, width / 2)
  const right = x + width
  const path =
    amount >= 0
      ? `M${x},${bottom}V${top + r}Q${x},${top} ${x + r},${top}H${right - r}Q${right},${top} ${right},${top + r}V${bottom}Z`
      : `M${x},${top}V${bottom - r}Q${x},${bottom} ${x + r},${bottom}H${right - r}Q${right},${bottom} ${right},${bottom - r}V${top}Z`
  return <path d={path} fill={amount >= 0 ? COLORS.up : COLORS.down} />
}

/** Results per day, week or month. `target`, when given, is drawn as a step beside the bars. */
export function PnlChart({
  label,
  data,
  name,
  formatX,
  formatXLong = formatX,
  height = HEIGHT,
  targetName,
}: Omit<Shared, 'series'> & { name: string; targetName?: string }) {
  const series: Series[] = [
    { key: 'pnl', name, color: COLORS.up },
    ...(targetName ? [{ key: 'target', name: targetName, color: COLORS.plan, dashed: true }] : []),
  ]
  // Bars encode length, so zero is always on the axis.
  const values = numbers(data, series.map((item) => item.key))
  const scale = niceScale(Math.min(0, ...values), Math.max(0, ...values))
  return (
    <div role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
        <ComposedChart data={data} margin={margin} barCategoryGap={2}>
          {frame(formatX, scale)}
          <ReferenceLine y={0} stroke="var(--color-line-strong)" />
          <Tooltip
            cursor={{ fill: 'rgb(255 255 255 / 0.05)' }}
            isAnimationActive={false}
            content={<ChartTooltip series={series} formatX={formatXLong} signed />}
          />
          <Bar dataKey="pnl" maxBarSize={24} isAnimationActive={false} shape={SignedColumn} />
          {targetName && (
            <Line
              dataKey="target"
              type="step"
              stroke={COLORS.plan}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              dot={data.length === 1 ? { r: 3, fill: COLORS.plan } : false}
              activeDot={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
