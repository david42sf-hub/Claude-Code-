import { ChartLine, Table2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Card, DataTable, type Column } from '../ui'

export interface Series {
  key: string
  name: string
  color: string
  dashed?: boolean
}

export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
      {series.map((item) => (
        <li key={item.key} className="flex items-center gap-2">
          <svg width="18" height="4" aria-hidden>
            <line
              x1="0"
              x2="18"
              y1="2"
              y2="2"
              stroke={item.color}
              strokeWidth="3"
              strokeDasharray={item.dashed ? '5 3' : undefined}
            />
          </svg>
          {item.name}
        </li>
      ))}
    </ul>
  )
}

/** Every chart has a table twin with the same numbers, one click away. */
export function ChartCard<T>({
  title,
  subtitle,
  legend = [],
  rows,
  columns,
  rowKey,
  emptyMessage = 'Record a daily result to see this chart.',
  projection,
  className,
  children,
}: {
  title: string
  subtitle?: ReactNode
  legend?: Series[]
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T) => string
  emptyMessage?: string
  projection?: boolean
  className?: string
  children: ReactNode
}) {
  const [asTable, setAsTable] = useState(false)
  return (
    <Card
      title={title}
      subtitle={subtitle}
      projection={projection}
      className={className}
      action={
        rows.length > 0 && (
          <button
            type="button"
            onClick={() => setAsTable(!asTable)}
            className="-my-1 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm text-muted hover:bg-raised hover:text-ink"
          >
            {asTable ? <ChartLine size={15} /> : <Table2 size={15} />}
            {asTable ? 'Chart' : 'Table'}
            <span className="sr-only"> view of {title}</span>
          </button>
        )
      }
    >
      {rows.length === 0 ? (
        <p className="flex h-56 items-center justify-center text-center text-sm text-faint">
          {emptyMessage}
        </p>
      ) : asTable ? (
        <div className="max-h-72 overflow-y-auto">
          <DataTable caption={title} columns={columns} rows={rows.toReversed()} rowKey={rowKey} />
        </div>
      ) : (
        <>
          {legend.length > 1 && <Legend series={legend} />}
          {children}
        </>
      )}
    </Card>
  )
}
