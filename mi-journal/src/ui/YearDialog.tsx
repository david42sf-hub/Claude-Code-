import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { writtenDays } from '../db'
import { capitalize, countDays, daysOf, longDate, MONTHS, weekdayIndex, type DayKey } from '../dates'
import { lookOf } from '../looks'
import { Icon } from './Icon'
import { Modal } from './Modal'

interface Props {
  year: number
  today: DayKey
  onDay: (day: DayKey) => void
  onMonth: (month: string) => void
  onClose: () => void
}

export function YearDialog({ year: first, today, onDay, onMonth, onClose }: Props) {
  const [year, setYear] = useState(first)
  const key = String(year).padStart(4, '0')
  const written = useLiveQuery(() => writtenDays(`${key}-01-01`, `${key}-12-31`), [key])
  const total = written && new Set([...written.text, ...written.photos]).size

  return (
    <Modal title="Tu año" wide onClose={onClose}>
      <div className="modal-body">
        <div className="year-head">
          <button type="button" className="round" onClick={() => setYear(year - 1)} disabled={year <= 1} aria-label="Año anterior">
            <Icon name="left" />
          </button>
          <p className="big" aria-live="polite">{year}</p>
          <button type="button" className="round" onClick={() => setYear(year + 1)} disabled={year >= 9999} aria-label="Año siguiente">
            <Icon name="right" />
          </button>
          <p className="hint">{total === undefined ? '' : total ? `${countDays(total)} en tu journal` : 'Nada escrito este año'}</p>
        </div>
        <div className="months">
          {MONTHS.map((name, i) => {
            const month = `${key}-${String(i + 1).padStart(2, '0')}`
            const days = daysOf(month)
            return (
              <section key={name} className="look month" data-look={lookOf('auto', month)} aria-label={capitalize(name)}>
                <button type="button" className="month-name" onClick={() => onMonth(month)}>{capitalize(name)}</button>
                <div className="month-days">
                  {days.map((day, n) => {
                    const text = written?.text.has(day)
                    const photos = written?.photos.has(day)
                    const has = text || photos
                    return (
                      <button
                        key={day}
                        type="button"
                        className={`${has ? 'has' : ''}${day === today ? ' now' : ''}`}
                        style={n === 0 ? { gridColumnStart: weekdayIndex(day) + 1 } : undefined}
                        // Con el teclado se recorren solo los días con contenido; a los demás se llega por el mes.
                        tabIndex={has || day === today ? 0 : -1}
                        aria-label={`${longDate(day)}${text ? ', con texto' : ''}${photos ? ', con fotos' : ''}`}
                        aria-current={day === today ? 'date' : undefined}
                        onClick={() => onDay(day)}
                      >
                        {n + 1}
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}
