import { useLiveQuery } from 'dexie-react-hooks'
import { db, hasText } from '../db'
import { addMonths, longDate, monthGrid, monthName, monthOf, MONTHS, capitalize, type DayKey } from '../dates'
import { Icon } from './Icon'

interface Props {
  month: string
  onMonth: (month: string) => void
  today: DayKey
  onDay: (day: DayKey) => void
  /** Día abierto. */
  selected?: DayKey
  /** Con `marked`, el calendario sirve para marcar varios días con texto. */
  marked?: Set<DayKey>
}

const WEEK = [
  ['L', 'lunes'], ['M', 'martes'], ['X', 'miércoles'], ['J', 'jueves'], ['V', 'viernes'], ['S', 'sábado'], ['D', 'domingo'],
]

export function Calendar({ month, onMonth, today, onDay, selected, marked }: Props) {
  const grid = monthGrid(month)
  const written = useLiveQuery(async () => {
    const days = await db.entries.where('date').between(grid[0], grid[41], true, true).toArray()
    return new Set(days.filter(hasText).map((d) => d.date))
  }, [month])
  const firstYear = useLiveQuery(async () => Number((await db.entries.orderBy('date').first())?.date.slice(0, 4)) || undefined)

  const [year, monthNumber] = month.split('-').map(Number)
  const thisYear = Number(today.slice(0, 4))
  const from = Math.min(year, firstYear ?? year, thisYear - 20)
  const to = Math.max(year, thisYear + 5)
  const go = (y: number, m: number) => onMonth(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`)

  return (
    <section className="calendar" aria-label={`Calendario, ${monthName(month)}`}>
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
        {grid.map((day) => {
          const has = written?.has(day) ?? false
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
              aria-label={`${longDate(day)}${has ? ', con texto' : ''}`}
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
    </section>
  )
}
