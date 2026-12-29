import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState, type CSSProperties } from 'react'
import { db, writtenDays } from '../db'
import { addMonths, longDate, monthGrid, monthName, monthOf, MONTHS, capitalize, type DayKey } from '../dates'
import { Icon } from './Icon'

interface Props {
  month: string
  onMonth: (month: string) => void
  today: DayKey
  onDay: (day: DayKey) => void
  /** Día abierto. */
  selected?: DayKey
  /** Abre la vista del año entero. */
  onYear?: () => void
  /** Con `marked`, el calendario sirve para marcar varios días con contenido. */
  marked?: Set<DayKey>
}

const WEEK = [
  ['L', 'lunes'], ['M', 'martes'], ['X', 'miércoles'], ['J', 'jueves'], ['V', 'viernes'], ['S', 'sábado'], ['D', 'domingo'],
]

export function Calendar({ month, onMonth, today, onDay, onYear, selected, marked }: Props) {
  const grid = monthGrid(month)
  const [turn, setTurn] = useState({ month, dir: 0 })
  if (turn.month !== month) setTurn({ month, dir: month < turn.month ? -1 : 1 })
  const at = selected ? grid.indexOf(selected) : -1

  // En pantallas táctiles, deslizar el calendario cambia de mes.
  const touch = useRef<{ x: number; y: number } | null>(null)
  const written = useLiveQuery(() => writtenDays(grid[0], grid[41]), [month])
  const firstYear = useLiveQuery(async () => {
    const first = [await db.entries.orderBy('date').first(), await db.photos.orderBy('date').first()]
    return Math.min(...first.filter((d) => d !== undefined).map((d) => Number(d.date.slice(0, 4))))
  })

  const [year, monthNumber] = month.split('-').map(Number)
  const thisYear = Number(today.slice(0, 4))
  const from = Math.min(year, firstYear ?? year, thisYear - 20)
  const to = Math.max(year, thisYear + 5)
  const go = (y: number, m: number) => onMonth(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`)

  return (
    <section
      className="calendar"
      aria-label={`Calendario, ${monthName(month)}`}
      style={{ '--dir': turn.dir } as CSSProperties}
      onTouchStart={(e) => {
        touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
      }}
      onTouchEnd={(e) => {
        if (!touch.current) return
        const dx = e.changedTouches[0].clientX - touch.current.x
        const dy = e.changedTouches[0].clientY - touch.current.y
        touch.current = null
        if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) onMonth(addMonths(month, dx < 0 ? 1 : -1))
      }}
    >
      <div className="calendar-head">
        <button type="button" className="round" onClick={() => onMonth(addMonths(month, -1))} aria-label="Mes anterior">
          <Icon name="left" />
        </button>
        <div className="calendar-month">
          <select aria-label="Mes" value={monthNumber} onChange={(e) => go(year, Number(e.target.value))}>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>{capitalize(m)}</option>
            ))}
          </select>
          <select aria-label="Año" value={year} onChange={(e) => go(Number(e.target.value), monthNumber)}>
            {Array.from({ length: to - from + 1 }, (_, i) => (
              <option key={i} value={from + i}>{from + i}</option>
            ))}
          </select>
          {onYear && (
            <button type="button" className="round" onClick={onYear} aria-label="Ver el año entero" title="Ver el año entero">
              <Icon name="grid" />
            </button>
          )}
        </div>
        <button type="button" className="round" onClick={() => onMonth(addMonths(month, 1))} aria-label="Mes siguiente">
          <Icon name="right" />
        </button>
      </div>
      <div className="week" aria-hidden="true">
        {WEEK.map(([short, name]) => (
          <span key={name}>{short}</span>
        ))}
      </div>
      <div className="days">
        {at >= 0 && !marked && (
          <span className="cursor" aria-hidden="true" style={{ transform: `translate(${(at % 7) * 100}%, ${Math.floor(at / 7) * 100}%)` }} />
        )}
        <div className="days-grid" key={month}>
        {grid.map((day) => {
          const text = written?.text.has(day) ?? false
          const photos = written?.photos.has(day) ?? false
          const has = text || photos
          const pressed = marked ? marked.has(day) : day === selected
          const classes = ['day']
          if (monthOf(day) !== month) classes.push('outside')
          if (day === today) classes.push('today')
          if (has) classes.push('written')
          if (pressed) classes.push('on')
          return (
            <button
              key={day}
              type="button"
              className={classes.join(' ')}
              data-day={day}
              aria-label={`${longDate(day)}${text ? ', con texto' : ''}${photos ? ', con fotos' : ''}`}
              aria-pressed={pressed}
              aria-current={day === today ? 'date' : undefined}
              disabled={!!marked && !has}
              onClick={() => onDay(day)}
            >
              {Number(day.slice(8))}
            </button>
          )
        })}
        </div>
      </div>
    </section>
  )
}
