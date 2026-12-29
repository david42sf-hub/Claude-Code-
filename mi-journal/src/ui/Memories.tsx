import { useLiveQuery } from 'dexie-react-hooks'
import { dayMonthYear, type DayKey } from '../dates'
import { memoriesOf, memoryLabel } from '../memories'
import { Picture } from './Photos'

interface Props {
  date: DayKey
  isToday: boolean
  onOpen: (day: DayKey) => void
}

/** Lo que se escribió en esta misma fecha hace un mes y en otros años. */
export function Memories({ date, isToday, onOpen }: Props) {
  const memories = useLiveQuery(() => memoriesOf(date), [date])
  if (!memories?.length) return null
  return (
    <section className="memories" aria-labelledby="recuerdos">
      <h2 id="recuerdos">Tal día como {isToday ? 'hoy' : 'este'}</h2>
      <ul>
        {memories.map((m) => (
          <li key={m.date}>
            <button type="button" onClick={() => onOpen(m.date)}>
              <span className="memory-date">
                <b>{memoryLabel(m.years, isToday)}</b> {dayMonthYear(m.date)}
              </span>
              {m.text && <span className="memory-text">{m.text.slice(0, 600).replace(/\s*\n\s*/g, '\n')}</span>}
              {m.photo && <Picture photo={m.photo} alt="Foto de ese día" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
