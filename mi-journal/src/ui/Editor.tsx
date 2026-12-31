import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { edit, flush, isStale, resetStatus, unsavedText, useSaveStatus } from '../autosave'
import { db, hasText, photosOf } from '../db'
import { capitalize, kindOf, longDate, monthName, MONTHS, weekday, type SheetKey } from '../dates'
import { addPhotos } from '../photos'
import { quoteFor } from '../quotes'
import { pieces } from '../search'
import type { Toast } from './App'
import { Icon } from './Icon'
import { Memories } from './Memories'
import { Photos } from './Photos'

interface Props {
  date: SheetKey
  /** Hacia dónde se pasó la página: -1 atrás, 1 adelante, 0 al abrir la app. */
  dir: number
  terms: string[]
  /** Es la hoja de hoy, la de este mes o la de este año. */
  isNow: boolean
  onOpen: (key: SheetKey) => void
  onDelete: () => void
  onToast: (toast: Toast) => void
}

/** La hoja de un día, de un mes o de un año. Se monta de nuevo (key) cada vez que se abre otro. */
export function Editor({ date, dir, terms, isNow, onOpen, onDelete, onToast }: Props) {
  // null = aún no se sabe qué hay en ese día; hasta entonces no se puede escribir encima.
  const [text, setText] = useState<string | null>(() => unsavedText(date) ?? null)
  const area = useRef<HTMLTextAreaElement>(null)
  const under = useRef<HTMLDivElement>(null)
  const status = useSaveStatus()
  const entry = useLiveQuery(async () => (await db.entries.get(date)) ?? null, [date])
  const photos = useLiveQuery(() => photosOf(date), [date]) ?? []
  const [adding, setAdding] = useState(false)
  const [over, setOver] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const ready = text !== null
  const kind = kindOf(date)
  const quote = kind === 'dia' ? quoteFor(date) : null

  const write = (next: string) => {
    setText(next)
    edit(date, next)
  }

  async function add(files: File[]) {
    if (files.length === 0) return
    setAdding(true)
    try {
      const { failed } = await addPhotos(date, files)
      if (failed.length) onToast({ text: `No se ${failed.length === 1 ? 'pudo abrir' : 'pudieron abrir'} ${failed.join(', ')}. Prueba con JPG o PNG.` })
    } catch (e) {
      console.error(e)
      onToast({ text: 'No se pudieron guardar todas las fotos. Puede que falte espacio en el dispositivo.' })
    }
    setAdding(false)
  }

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
    <article
      className={over ? 'sheet over' : 'sheet'}
      style={{ '--dir': dir } as CSSProperties}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        setOver(false)
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        void add([...e.dataTransfer.files])
      }}
    >
      <div className="sheet-head">
        <h1>
          <span className="sr">{longDate(date)}</span>
          <span className={kind === 'mes' ? 'number word' : 'number'} aria-hidden="true">
            {kind === 'dia' ? Number(date.slice(8)) : kind === 'mes' ? capitalize(MONTHS[Number(date.slice(5)) - 1]) : date}
          </span>
          <span className="names" aria-hidden="true">
            <b>{kind === 'dia' ? weekday(date) : kind === 'mes' ? date.slice(0, 4) : 'Año'}</b>
            {kind === 'dia' ? monthName(date.slice(0, 7)) : `Tu hoja del ${kind === 'mes' ? 'mes' : 'año'}`}
          </span>
        </h1>
        {quote && (
          <figure className="quote">
            <blockquote>{quote.text}</blockquote>
            <figcaption>{quote.source}</figcaption>
          </figure>
        )}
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
          <div className="tools">
            <button type="button" className="quiet" onClick={() => picker.current!.click()} disabled={adding}>
              <Icon name="image" /> {adding ? 'Guardando…' : 'Añadir foto'}
            </button>
            <button type="button" className="quiet" onClick={onDelete} disabled={!text?.trim() && photos.length === 0}>
              <Icon name="trash" /> Borrar<span className="wide"> {kind === 'dia' ? 'día' : 'hoja'}</span>
            </button>
            <input
              ref={picker}
              type="file"
              accept="image/*"
              multiple
              hidden
              aria-label="Fotos"
              onChange={(e) => {
                const files = [...(e.target.files ?? [])]
                e.target.value = ''
                void add(files)
              }}
            />
          </div>
        </div>
      </div>
      <Photos
        photos={photos}
        onToast={onToast}
        onText={(t) => write(text?.trim() ? `${text.trimEnd()}\n\n${t}` : t)}
      />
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
          onChange={(e) => write(e.target.value)}
          onPaste={(e) => {
            const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
            // Al copiar de Word u otra app también viene el texto: entonces manda el texto.
            if (files.length === 0 || e.clipboardData.types.includes('text/plain')) return
            e.preventDefault()
            void add(files)
          }}
          onBlur={() => void flush()}
        />
      </div>
      <Memories date={date} isNow={isNow} onOpen={onOpen} />
    </article>
  )
}
