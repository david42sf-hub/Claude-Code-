import { useLiveQuery } from 'dexie-react-hooks'
import { dayMonthYear, kindOf, type SheetKey } from '../dates'
import { memoriesOf, memoryLabel } from '../memories'
import { Picture } from './Photos'

interface Props {
  date: SheetKey
  /** Es la hoja de hoy, la de este mes o la de este año. */
  isNow: boolean
  onOpen: (key: SheetKey) => void
}

/** Lo que se escribió en esta misma fecha hace un mes y en otros años. */
export function Memories({ date, isNow, onOpen }: Props) {
  const memories = useLiveQuery(() => memoriesOf(date), [date])
  if (!memories?.length) return null
  return (
    <section className="memories" aria-labelledby="recuerdos">
      <h2 id="recuerdos">{{ dia: `Tal día como ${isNow ? 'hoy' : 'este'}`, mes: 'Este mes, otros años', anio: 'Otros años' }[kindOf(date)]}</h2>
      <ul>
        {memories.map((m) => (
          <li key={m.date}>
            <button type="button" onClick={() => onOpen(m.date)}>
              <span className="memory-date">
                <b>{memoryLabel(m.years, isNow)}</b> {dayMonthYear(m.date)}
              </span>
              {m.text && <span className="memory-text">{m.text.slice(0, 600).replace(/\s*\n\s*/g, '\n')}</span>}
              {m.photo && <Picture photo={m.photo} alt="Foto de entonces" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
