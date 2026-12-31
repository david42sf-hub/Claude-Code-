import { X } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'

export type Tone = 'default' | 'up' | 'down' | 'warn' | 'out' | 'muted'

export const toneText: Record<Tone, string> = {
  default: 'text-ink',
  up: 'text-up',
  down: 'text-down',
  warn: 'text-warn',
  out: 'text-out',
  muted: 'text-muted',
}

/** Green above zero, red below, plain at zero. */
export const pnlTone = (value: number): Tone => (value > 0 ? 'up' : value < 0 ? 'down' : 'default')

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-up text-page hover:bg-up/90 font-semibold',
  secondary: 'border border-line-strong bg-raised text-ink hover:border-faint',
  ghost: 'text-muted hover:bg-raised hover:text-ink',
  danger: 'border border-down-mark/60 text-down hover:bg-down-mark/15',
}

export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:h-10 ${variants[variant]} ${className}`}
      {...props}
    />
  )
}

export function IconButton({
  label,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 ${className}`}
      {...props}
    />
  )
}

export function Card({
  title,
  subtitle,
  action,
  className = '',
  projection = false,
  children,
}: {
  title?: ReactNode
  subtitle?: ReactNode
  action?: ReactNode
  className?: string
  /** Dashed outline: everything inside is theoretical, not an actual result. */
  projection?: boolean
  children: ReactNode
}) {
  return (
    <section
      className={`min-w-0 rounded-card border pane p-5 sm:p-6 ${projection ? 'border-dashed border-line-strong' : ''} ${className}`}
    >
      {(title || action) && (
        <header className="mb-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <header className="mb-2 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 max-w-2xl text-muted">{description}</p>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  )
}

export function Stat({
  label,
  value,
  tone = 'default',
  hint,
  size = 'md',
}: {
  label: string
  value: ReactNode
  tone?: Tone
  hint?: ReactNode
  size?: 'md' | 'lg'
}) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd
        className={`mt-1 font-semibold tracking-tight ${size === 'lg' ? 'text-2xl sm:text-3xl' : 'text-xl'} ${toneText[tone]}`}
      >
        {value}
      </dd>
      {hint && <dd className="mt-0.5 text-sm text-faint">{hint}</dd>}
    </div>
  )
}

/** Label on the left, amount on the right. */
export function Row({
  label,
  value,
  tone = 'default',
}: {
  label: ReactNode
  value: ReactNode
  tone?: Tone
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2.5 last:border-0 last:pb-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`text-right font-medium tabular-nums ${toneText[tone]}`}>{value}</dd>
    </div>
  )
}

const barTone: Record<Tone, string> = {
  default: 'bg-ink',
  up: 'bg-up-mark',
  down: 'bg-down-mark',
  warn: 'bg-warn',
  out: 'bg-out-mark',
  muted: 'bg-plan',
}

/** An amount with its percentage: beside it, or underneath in tables. */
export function Amount({
  pct,
  below = false,
  children,
}: {
  pct: ReactNode
  below?: boolean
  children: ReactNode
}) {
  return (
    <span className={below ? '' : 'inline-flex flex-wrap items-baseline justify-end gap-x-1.5'}>
      <span>{children}</span>
      <span className={`font-normal text-faint ${below ? 'block text-xs' : 'text-[13px]'}`}>{pct}</span>
    </span>
  )
}

export function Meter({
  label,
  value,
  tone = 'up',
  marks = [],
  className = 'h-2',
}: {
  label: string
  /** 0–100; clamped for drawing. */
  value: number
  tone?: Tone
  marks?: number[]
  className?: string
}) {
  const width = Math.min(100, Math.max(0, value))
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(width)}
      className={`relative overflow-hidden rounded-full bg-line ${className}`}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ${barTone[tone]}`}
        style={{ width: `${width}%` }}
      />
      {marks.map((mark) => (
        <span
          key={mark}
          className="absolute inset-y-0 w-0.5 bg-surface"
          style={{ left: `${mark}%` }}
        />
      ))}
    </div>
  )
}

export function Badge({ tone = 'muted', children }: { tone?: Tone; children: ReactNode }) {
  const styles: Record<Tone, string> = {
    default: 'border-line-strong text-ink',
    up: 'border-up-mark/50 bg-up-mark/12 text-up',
    down: 'border-down-mark/60 bg-down-mark/12 text-down',
    warn: 'border-warn/50 bg-warn/10 text-warn',
    out: 'border-out-mark/50 text-out',
    muted: 'border-line-strong text-muted',
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] font-medium whitespace-nowrap ${styles[tone]}`}
    >
      {children}
    </span>
  )
}

export function ProjectionBadge() {
  return (
    <span className="inline-flex shrink-0 rounded-full border border-dashed border-faint px-2.5 py-0.5 text-[13px] font-medium whitespace-nowrap text-muted">
      Theoretical projection
    </span>
  )
}

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string
  error?: string | null
  hint?: ReactNode
  children: (props: {
    id: string
    'aria-invalid': boolean
    'aria-describedby': string | undefined
  }) => ReactNode
}) {
  const id = useId()
  const message = error || hint
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-muted">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': !!error,
        'aria-describedby': message ? `${id}-message` : undefined,
      })}
      {message && (
        <p id={`${id}-message`} className={`mt-1.5 text-sm ${error ? 'text-down' : 'text-faint'}`}>
          {message}
        </p>
      )}
    </div>
  )
}

export function Dialog({
  title,
  onClose,
  wide = false,
  children,
}: {
  title: string
  wide?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      className={`m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] ${wide ? 'max-w-5xl' : 'max-w-lg'} overflow-y-auto rounded-xl border border-line-strong pane pane-over p-5 text-ink sm:p-6`}
    >
      <header className="mb-5 flex items-center justify-between gap-4">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <IconButton label="Close" onClick={onClose} className="-mr-2">
          <X size={18} />
        </IconButton>
      </header>
      {children}
    </dialog>
  )
}

export function ConfirmDialog({
  title,
  confirmLabel,
  onConfirm,
  onClose,
  children,
}: {
  title: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="text-muted">{children}</div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="danger"
          onClick={() => {
            onConfirm()
            onClose()
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}

export interface Column<T> {
  header: string
  cell: (row: T) => ReactNode
  align?: 'left' | 'right'
  /** Lets long text break onto several lines on small screens. */
  wrap?: boolean
}

/** First column names the row and stays in view while the rest scrolls sideways. */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  pinLast = false,
}: {
  caption: string
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  /** Keeps the last column in view too, for row actions. */
  pinLast?: boolean
}) {
  const align = (column: Column<T>, index: number) =>
    (column.align ?? (index === 0 ? 'left' : 'right')) === 'left' ? 'text-left' : 'text-right'
  // Pinned cells need an opaque ground, so they are pinned only while there is something to scroll.
  const scroller = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState(false)
  useEffect(() => {
    const box = scroller.current!
    const observer = new ResizeObserver(() => setPinned(box.scrollWidth > box.clientWidth))
    observer.observe(box)
    observer.observe(box.firstElementChild!)
    return () => observer.disconnect()
  }, [])
  const sticky = (index: number) =>
    index === 0
      ? `${pinned ? 'sticky left-0 z-[1] bg-surface' : ''}`
      : pinLast && index === columns.length - 1
        ? `pl-2 ${pinned ? 'sticky right-0 z-[1] bg-surface' : ''}`
        : ''
  const spacing = 'pr-4 last:pr-0 lg:pr-5'
  return (
    <div ref={scroller} className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b">
            {columns.map((column, index) => (
              <th
                key={column.header}
                scope="col"
                className={`py-2 font-medium whitespace-nowrap text-muted ${spacing} ${align(column, index)} ${sticky(index)}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b last:border-0">
              {columns.map((column, index) => (
                <td
                  key={column.header}
                  className={`py-2.5 ${column.wrap ? '' : 'whitespace-nowrap'} ${spacing} ${align(column, index)} ${sticky(index)}`}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Signed({ value, children }: { value: number; children: ReactNode }) {
  return <span className={toneText[pnlTone(value)]}>{children}</span>
}

export function Notice({
  tone = 'muted',
  icon,
  children,
}: {
  tone?: 'muted' | 'warn' | 'down' | 'up'
  icon?: ReactNode
  children: ReactNode
}) {
  const styles = {
    muted: 'border-line-strong text-muted',
    warn: 'border-warn/45 bg-warn/8 text-ink [&_svg]:text-warn',
    down: 'border-down-mark/60 bg-down-mark/10 text-ink [&_svg]:text-down',
    up: 'border-up-mark/45 bg-up-mark/8 text-ink [&_svg]:text-up',
  }
  return (
    <div className={`notice flex items-start gap-3 rounded-md border px-4 py-3 text-sm ${styles[tone]}`}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
