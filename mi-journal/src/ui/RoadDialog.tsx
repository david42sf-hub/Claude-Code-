import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react'
import { AREAS, hideWin, readWins, roadmap, showWin, type Area, type Win } from '../achievements'
import { askClaude, canReadTexts } from '../claude'
import { dayMonthYear, type SheetKey } from '../dates'
import { db, type Milestone } from '../db'
import { addMilestone, countMilestones, editMilestone, KINDS, type Kind } from '../milestones'
import { Icon } from './Icon'
import { MilestoneForm, type MilestoneInput } from './MilestoneForm'
import { Modal } from './Modal'

interface Props {
  onOpen: (key: SheetKey) => void
  onClose: () => void
}

const kindOfWin = (w: Win): Kind => w.milestone?.kind ?? 'logro'
const reveal = (li: HTMLLIElement | null) => li?.scrollIntoView({ block: 'center' })
const sheets = (n: number) => `${n} ${n === 1 ? 'hoja' : 'hojas'}`

export function RoadDialog({ onOpen, onClose }: Props) {
  const road = useLiveQuery(roadmap)
  const [area, setArea] = useState<Area | null>(null)
  const [kind, setKind] = useState<Kind | 'top' | null>(null)
  const [canAsk, setCanAsk] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  /** Lo último que se hizo, para poder deshacerlo. */
  const [notice, setNotice] = useState<{ text: string; undo: () => Promise<unknown> } | null>(null)
  const [form, setForm] = useState<{ milestone?: Milestone } | null>(null)
  /** El recién añadido o cambiado, para llevar la vista hasta él. */
  const [fresh, setFresh] = useState<string | null>(null)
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
    setNotice({
      text: win.milestone ? 'Quitado del camino. Puedes volver a ponerlo cuando quieras.' : 'Quitado del camino. Lo que escribiste sigue en su hoja.',
      undo: () => showWin(win),
    })
  }
  async function show(win: Win) {
    await showWin(win)
    setNotice(null)
  }

  async function save(input: MilestoneInput) {
    const before = form?.milestone
    if (before) {
      await editMilestone(before, input)
      setNotice({ text: 'Cambios guardados.', undo: () => db.milestones.put(before) })
      setFresh(before.id)
    } else {
      const added = await addMilestone(input)
      setNotice({ text: 'Añadido a tu camino.', undo: () => db.milestones.delete(added.id) })
      setFresh(added.id)
    }
    // Con un filtro puesto podría no verse.
    setKind(null)
    setArea(null)
  }

  const shown = road?.shown ?? []
  const areas = (Object.keys(AREAS) as Area[]).filter((a) => shown.some((w) => w.area === a))
  const chosen = area && areas.includes(area) ? area : null
  const marked = shown.some((w) => w.milestone)
  const kinds = marked ? [...(shown.some((w) => w.milestone?.top) ? ['top' as const] : []), ...(Object.keys(KINDS) as Kind[]).filter((k) => shown.some((w) => kindOfWin(w) === k))] : []
  const chosenKind = kind && kinds.includes(kind) ? kind : null
  const visible = shown.filter((w) => (!chosen || w.area === chosen) && (!chosenKind || (chosenKind === 'top' ? w.milestone?.top : kindOfWin(w) === chosenKind)))
  const last = visible.at(-1)

  return (
    <>
    <Modal title="Mis logros" wide onClose={onClose}>
      <div className="modal-body">
        {road && (
          <>
            <div className="road-head">
            <p className="hint">
              {shown.length
                ? `${marked ? `${countMilestones(shown.length)} en tu camino` : `${shown.length} ${shown.length === 1 ? 'logro' : 'logros'} en lo que has escrito`}. Toca uno para abrir su hoja.`
                : road.first
                  ? 'Todavía no encuentro logros en lo que has escrito. Aparecerán aquí cuando cuentes algo que conseguiste, terminaste o superaste.'
                  : 'Tu camino se irá llenando con lo que escribas en tu journal, y también puedes añadir logros tú.'}
            </p>
              <button type="button" className={shown.length || !canAsk ? 'primary' : 'secondary'} onClick={() => setForm({})}>
                <Icon name="plus" /> Añadir logro
              </button>
            </div>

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

            {kinds.length > 1 && (
              <div className="chips strip" role="group" aria-label="Tipo de hito">
                {([null, ...kinds] as const).map((k) => (
                  <label key={k ?? 'todo'}>
                    <input type="radio" name="kind" checked={chosenKind === k} onChange={() => setKind(k)} />
                    <span>{k === null ? 'Todos' : k === 'top' ? 'TOP' : KINDS[k]}</span>
                  </label>
                ))}
              </div>
            )}
            {areas.length > 1 && (
              <div className="chips strip" role="group" aria-label="Tema">
                {([null, ...areas] as const).map((a) => (
                  <label key={a ?? 'todo'}>
                    <input type="radio" name="area" checked={chosen === a} onChange={() => setArea(a)} />
                    <span>{a ? AREAS[a] : 'Todo'}</span>
                  </label>
                ))}
              </div>
            )}

            {shown.length > 0 && visible.length === 0 && <p>No hay ninguno con ese tipo y ese tema a la vez.</p>}
            {visible.length > 0 && (
              <ol className="road">
                <li><span className="stop"><Icon name="flag" /> Hoy</span></li>
                {visible.map((win, i) => {
                  const year = win.date.slice(0, 4)
                  const mark = win.milestone
                  return (
                    <Fragment key={mark?.id ?? `${win.date} ${win.quote} ${win.title}`}>
                      {year !== visible[i - 1]?.date.slice(0, 4) && <li><h3 className="stop soft">{year}</h3></li>}
                      <li ref={mark?.id === fresh && mark ? reveal : undefined} className={`${i % 2 ? 'even' : ''}${mark && mark.id === fresh ? ' fresh' : ''}`} data-kind={mark?.kind} style={mark && ({ '--size': mark.importance || 5 } as CSSProperties)}>
                        <span className="node" title={mark ? KINDS[mark.kind] : AREAS[win.area]}><Icon name={mark?.kind ?? win.area} /></span>
                        <div className="win">
                          <button type="button" className="win-open" onClick={() => onOpen(win.date)}>
                            <span className="win-date">
                              {dayMonthYear(win.date)} · {!mark ? AREAS[win.area] : mark.importance ? `Importancia ${mark.importance}` : KINDS[mark.kind]}
                            </span>
                            {mark && (mark.top || mark.stars > 0) && (
                              <span className="win-rank">
                                {mark.top && <b>TOP</b>}
                                {mark.stars > 0 && <span role="img" aria-label={`${mark.stars} de 3 estrellas`}>{'★'.repeat(mark.stars)}<i>{'★'.repeat(3 - mark.stars)}</i></span>}
                              </span>
                            )}
                            <span className="win-title">{win.title}</span>
                            {mark && (
                              <span className="win-tags">
                                <b>{KINDS[mark.kind]}</b>
                                {mark.tags.map((t) => <span key={t}>{t}</span>)}
                              </span>
                            )}
                            {mark ? mark.text && <span className="win-text">{mark.text}</span> : !win.quote.startsWith(win.title.replace(/…$/, '')) && !win.quote.includes(win.title) && <span className="win-quote">«{win.quote}»</span>}
                          </button>
                          <span className="win-actions">
                          {mark && (
                            <button type="button" className="round" aria-label={`Editar: ${win.title}`} title="Editar" onClick={() => setForm({ milestone: mark })}>
                              <Icon name="pencil" />
                            </button>
                          )}
                          <button type="button" className="round" aria-label={`Quitar del camino: ${win.title}`} title="Quitar del camino" onClick={() => void hide(win)}>
                            <Icon name="close" />
                          </button>
                          </span>
                        </div>
                      </li>
                    </Fragment>
                  )
                })}
                {road.first && last && road.first <= last.date && (
                  <li><span className="stop soft">Aquí empezó tu journal: {dayMonthYear(road.first).toLowerCase()}</span></li>
                )}
              </ol>
            )}

            {road.hidden.length > 0 && (
              <details className="removed">
                <summary>Quitados ({road.hidden.length})</summary>
                <ul>
                  {road.hidden.map((win) => (
                    <li key={win.milestone?.id ?? `${win.date} ${win.quote}`}>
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
      {notice && (
        <footer>
          <p role="status">{notice.text}</p>
          <button type="button" className="secondary" onClick={() => void notice.undo().then(() => setNotice(null))}>Deshacer</button>
        </footer>
      )}
    </Modal>
    {form && <MilestoneForm milestone={form.milestone} onSave={save} onClose={() => setForm(null)} />}
    </>
  )
}
