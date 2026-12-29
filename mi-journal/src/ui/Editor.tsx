import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { edit, flush, isStale, resetStatus, unsavedText, useSaveStatus } from '../autosave'
import { db, hasText } from '../db'
import { longDate, monthName, weekday, type DayKey } from '../dates'
import { pieces } from '../search'
import { Icon } from './Icon'

interface Props {
  date: DayKey
  /** Hacia dónde se pasó la página: -1 atrás, 1 adelante, 0 al abrir la app. */
  dir: number
  terms: string[]
  onDelete: () => void
}

/** La hoja de un día. Se monta de nuevo (key) cada vez que se abre otro. */
export function Editor({ date, dir, terms, onDelete }: Props) {
  // null = aún no se sabe qué hay en ese día; hasta entonces no se puede escribir encima.
  const [text, setText] = useState<string | null>(() => unsavedText(date) ?? null)
  const area = useRef<HTMLTextAreaElement>(null)
  const under = useRef<HTMLDivElement>(null)
  const status = useSaveStatus()
  const entry = useLiveQuery(async () => (await db.entries.get(date)) ?? null, [date])
  const ready = text !== null

  useEffect(() => {
    if (entry === undefined || unsavedText(date) !== undefined) return
    if (entry && isStale(date, entry.updatedAt)) return
    setText(entry?.text ?? '')
  }, [entry, date])

  useEffect(
    () => () => {
      void flush()
      resetStatus()
    },
    [],
  )

  // Con teclado físico se puede escribir nada más abrir; en el celular no se despliega el teclado solo.
  useEffect(() => {
    if (!ready || terms.length > 0) return
    const el = area.current!
    const active = document.activeElement
    if (matchMedia('(pointer: fine)').matches && !active?.closest('dialog, input')) {
      el.focus({ preventScroll: true })
      el.setSelectionRange(el.value.length, el.value.length)
    }
  }, [ready])

  const highlighted = useMemo(
    () => (terms.length && text ? pieces(text, terms) : null),
    [text, terms],
  )
  useEffect(() => {
    if (ready && terms.length) under.current?.querySelector('mark')?.scrollIntoView({ block: 'center' })
  }, [ready, terms])

  const saved = status === 'saved' || (status === 'idle' && hasText(entry))
  return (
    <article className="sheet" style={{ '--dir': dir } as CSSProperties}>
      <div className="sheet-head">
        <h1>
          <span className="sr">{longDate(date)}</span>
          <span className="number" aria-hidden="true">{Number(date.slice(8))}</span>
          <span className="names" aria-hidden="true">
            <b>{weekday(date)}</b>
            {monthName(date.slice(0, 7))}
          </span>
        </h1>
        <div className="sheet-tools">
          <p className={`status ${status}`} role="status">
            {status === 'saving' ? 'Guardando…' : status === 'error' ? (
              <>
                No se pudo guardar.{' '}
                <button type="button" className="link" onClick={() => void flush()}>Reintentar</button>
              </>
            ) : saved ? (
              <>
                <Icon name="check" /> Guardado
              </>
            ) : null}
          </p>
          <button type="button" className="quiet" onClick={onDelete} disabled={!text?.trim()}>
            <Icon name="trash" /> Borrar día
          </button>
        </div>
      </div>
      <div className="paper">
        {/* Copia invisible del texto: da el alto a la hoja y resalta lo buscado. */}
        <div className="under" ref={under} aria-hidden="true">
          {highlighted ? highlighted.map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text)) : text}
          {'\n'}
        </div>
        <textarea
          ref={area}
          aria-label={`Texto del ${longDate(date)}`}
          value={text ?? ''}
          readOnly={!ready}
          autoCapitalize="sentences"
          onChange={(e) => {
            setText(e.target.value)
            edit(date, e.target.value)
          }}
          onBlur={() => void flush()}
        />
      </div>
    </article>
  )
}
