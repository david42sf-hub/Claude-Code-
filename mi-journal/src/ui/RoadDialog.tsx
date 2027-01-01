import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useRef, useState } from 'react'
import { AREAS, hideWin, readWins, roadmap, showWin, type Area, type Win } from '../achievements'
import { askClaude, canReadTexts } from '../claude'
import { dayMonthYear, type SheetKey } from '../dates'
import { Icon } from './Icon'
import { Modal } from './Modal'

interface Props {
  onOpen: (key: SheetKey) => void
  onClose: () => void
}

const sheets = (n: number) => `${n} ${n === 1 ? 'hoja' : 'hojas'}`

export function RoadDialog({ onOpen, onClose }: Props) {
  const road = useLiveQuery(roadmap)
  const [area, setArea] = useState<Area | null>(null)
  const [canAsk, setCanAsk] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [removed, setRemoved] = useState<Win | null>(null)
  const reading = useRef<AbortController | null>(null)

  useEffect(() => {
    void canReadTexts.then(setCanAsk)
    return () => reading.current?.abort()
  }, [])

  async function read() {
    const entries = road!.unread
    const control = new AbortController()
    reading.current = control
    setError('')
    setMessage('')
    setProgress({ done: 0, total: entries.length })
    try {
      await readWins(entries, async (prompt) => {
        control.signal.throwIfAborted()
        return askClaude(prompt, control.signal)
      }, (done) => setProgress({ done, total: entries.length }))
      setMessage(`Claude ha leído ${sheets(entries.length)}.`)
    } catch (e) {
      if (control.signal.aborted) setMessage('Lectura parada. Lo ya leído se queda guardado.')
      else {
        console.error(e)
        setError(e instanceof Error && !(e instanceof SyntaxError) ? e.message : 'No se entendió la respuesta de Claude. Prueba otra vez y seguirá donde estaba.')
      }
    }
    setProgress(null)
  }

  async function hide(win: Win) {
    await hideWin(win)
    setRemoved(win)
  }
  async function show(win: Win) {
    await showWin(win)
    setRemoved(null)
  }

  const shown = road?.shown ?? []
  const areas = (Object.keys(AREAS) as Area[]).filter((a) => shown.some((w) => w.area === a))
  const chosen = area && areas.includes(area) ? area : null
  const visible = chosen ? shown.filter((w) => w.area === chosen) : shown

  return (
    <Modal title="Mis logros" wide onClose={onClose}>
      <div className="modal-body">
        {road && (
          <>
            <p className="hint">
              {shown.length
                ? `${shown.length} ${shown.length === 1 ? 'logro' : 'logros'} en lo que has escrito. Toca uno para abrir su hoja.`
                : road.first
                  ? 'Todavía no encuentro logros en lo que has escrito. Aparecerán aquí cuando cuentes algo que conseguiste, terminaste o superaste.'
                  : 'Tu camino se irá llenando con lo que escribas en tu journal.'}
            </p>

            {canAsk && (progress || road.unread.length > 0) && (
              <div className="ask">
                {progress ? (
                  <>
                    <p role="status">Claude está leyendo: {progress.done} de {sheets(progress.total)}</p>
                    <progress value={progress.done} max={progress.total} aria-label="Lectura" />
                    <button type="button" className="secondary" onClick={() => reading.current?.abort()}>Parar</button>
                  </>
                ) : (
                  <>
                    <p>
                      Claude puede leerlo a fondo y encontrar más. Tus textos se le envían solo si pulsas el botón; los logros se guardan en este dispositivo.
                    </p>
                    <button type="button" className="primary" onClick={() => void read()}>Leer {sheets(road.unread.length)}</button>
                  </>
                )}
              </div>
            )}
            {message && <p role="status">{message}</p>}
            {error && <p className="error" role="alert">{error}</p>}

            {areas.length > 1 && (
              <div className="chips" role="group" aria-label="Ver solo">
                {([null, ...areas] as const).map((a) => (
                  <label key={a ?? 'todo'}>
                    <input type="radio" name="area" checked={chosen === a} onChange={() => setArea(a)} />
                    <span>{a ? AREAS[a] : 'Todo'}</span>
                  </label>
                ))}
              </div>
            )}

            {visible.length > 0 && (
              <ol className="road">
                <li><span className="stop"><Icon name="flag" /> Hoy</span></li>
                {visible.map((win, i) => {
                  const year = win.date.slice(0, 4)
                  return (
                    <Fragment key={`${win.date} ${win.quote} ${win.title}`}>
                      {year !== visible[i - 1]?.date.slice(0, 4) && <li><h3 className="stop soft">{year}</h3></li>}
                      <li className={i % 2 ? 'even' : undefined}>
                        <span className="node" title={AREAS[win.area]}><Icon name={win.area} /></span>
                        <div className="win">
                          <button type="button" className="win-open" onClick={() => onOpen(win.date)}>
                            <span className="win-date">{dayMonthYear(win.date)} · {AREAS[win.area]}</span>
                            <span className="win-title">{win.title}</span>
                            {!win.quote.startsWith(win.title.replace(/…$/, '')) && !win.quote.includes(win.title) && <span className="win-quote">«{win.quote}»</span>}
                          </button>
                          <button type="button" className="round" aria-label={`Quitar del camino: ${win.title}`} title="Quitar del camino" onClick={() => void hide(win)}>
                            <Icon name="close" />
                          </button>
                        </div>
                      </li>
                    </Fragment>
                  )
                })}
                {road.first && (
                  <li><span className="stop soft">Aquí empezó tu journal: {dayMonthYear(road.first).toLowerCase()}</span></li>
                )}
              </ol>
            )}

            {road.hidden.length > 0 && (
              <details className="removed">
                <summary>Quitados ({road.hidden.length})</summary>
                <ul>
                  {road.hidden.map((win) => (
                    <li key={`${win.date} ${win.quote}`}>
                      <span>{win.title}</span>
                      <button type="button" className="link" onClick={() => void show(win)}>Volver a poner</button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
      {removed && (
        <footer>
          <p role="status">Quitado del camino. Lo que escribiste sigue en su hoja.</p>
          <button type="button" className="secondary" onClick={() => void show(removed)}>Deshacer</button>
        </footer>
      )}
    </Modal>
  )
}
