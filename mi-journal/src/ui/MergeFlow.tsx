import { useState, type ReactNode } from 'react'
import { applyRestore, type Choice, type RestorePlan, type RestoreResult } from '../backup'
import { countDays, countPhotos, longDate, type DayKey } from '../dates'
import { countMilestones } from '../milestones'
import { Modal } from './Modal'

const CHOICES: { id: Choice; label: string }[] = [
  { id: 'conservar', label: 'Conservar el actual' },
  { id: 'reemplazar', label: 'Reemplazarlo' },
  { id: 'unir', label: 'Unir los dos' },
]
const PAGE = 30

interface Props {
  title: string
  doneTitle: string
  action: string
  fileName: string
  total: number
  /** Trae también hojas de meses o de años: entonces se cuentan hojas, no días. */
  mixed: boolean
  /** Avisos sobre lo que no se pudo leer del archivo. */
  notes?: string[]
  plan: RestorePlan
  onBack: () => void
  onClose: () => void
}

/** Incorpora días de un archivo: pregunta por los que ya existen, aplica y deja deshacer. */
export function MergeFlow({ title, doneTitle, action, fileName, total, mixed, notes = [], plan, onBack, onClose }: Props) {
  const count = (n: number) => (mixed ? `${n} ${n === 1 ? 'hoja' : 'hojas'}` : countDays(n))
  /** 'añadido', 'añadidos', 'añadida' o 'añadidas' */
  const agree = (stem: string, n: number) => `${stem}${mixed ? 'a' : 'o'}${n === 1 ? '' : 's'}`
  const [choices, setChoices] = useState<Map<DayKey, Choice>>(new Map())
  const [shown, setShown] = useState(PAGE)
  const [result, setResult] = useState<RestoreResult | null>(null)
  const [undone, setUndone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function apply() {
    setBusy(true)
    setError('')
    try {
      setResult(await applyRestore(plan, choices))
    } catch (e) {
      console.error(e)
      setError('No se pudo guardar. No se ha cambiado nada en tu journal. Puede que falte espacio en el dispositivo.')
    }
    setBusy(false)
  }

  if (result) {
    const lines = [
      result.added && `${count(result.added)} ${agree('añadid', result.added)}`,
      result.joined && `${count(result.joined)} con los dos textos unidos`,
      result.replaced && `${count(result.replaced)} ${agree('reemplazad', result.replaced)}`,
      result.kept && `${count(result.kept)} como ${result.kept === 1 ? 'estaba' : 'estaban'}`,
      result.photos && `${countPhotos(result.photos)} ${result.photos === 1 ? 'añadida' : 'añadidas'}`,
      result.milestones && `${countMilestones(result.milestones)} en Mis logros`,
    ].filter(Boolean)
    const changed = result.added + result.joined + result.replaced + result.photos + result.milestones > 0
    return (
      <Modal title={undone ? 'Deshecho' : doneTitle} onClose={onClose}>
        <div className="modal-body">
          {undone ? (
            <p>Tu journal está como antes.</p>
          ) : (
            <>
              <ul className="summary">{lines.map((l) => <li key={String(l)}>{l}</li>)}</ul>
              {changed && <p className="hint">Si no es lo que esperabas, puedes deshacerlo antes de cerrar esta ventana.</p>}
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer>
          {changed && !undone && (
            <button
              type="button"
              className="secondary"
              onClick={async () => {
                try {
                  await result.undo()
                  setUndone(true)
                } catch (e) {
                  console.error(e)
                  setError('No se pudo deshacer. Prueba otra vez.')
                }
              }}
            >
              Deshacer
            </button>
          )}
          <button type="button" className="primary" onClick={onClose}>Listo</button>
        </footer>
      </Modal>
    )
  }

  const { fresh, photosOnly, same, conflicts, milestones } = plan
  const undecided = conflicts.filter((c) => !choices.has(c.date)).length
  const all = CHOICES.find((o) => conflicts.length > 0 && conflicts.every((c) => choices.get(c.date) === o.id))?.id
  const nothing = fresh.length + photosOnly.length + conflicts.length + milestones.length === 0
  const item = (n: number, text: ReactNode) => n > 0 && <li>{count(n)} {text}</li>
  return (
    <Modal title={title} onClose={onClose}>
      <div className="modal-body">
        <p className="big">El archivo trae {total || !milestones.length ? count(total) : countMilestones(milestones.length)}</p>
        <p className="hint file">{fileName}</p>
        <ul className="summary">
          {item(fresh.length, `que no tienes aquí: se ${fresh.length === 1 ? 'añade' : 'añaden'}`)}
          {item(photosOnly.length, 'con fotos que te faltan: se añaden')}
          {item(same, `${same === 1 ? 'igual' : 'iguales'} a lo que ya tienes: no ${same === 1 ? 'cambia' : 'cambian'}`)}
          {item(conflicts.length, `que ya ${conflicts.length === 1 ? 'existe' : 'existen'} con otro texto: tú decides`)}
          {milestones.length > 0 && <li>{countMilestones(milestones.length)} de Mis logros que no tienes aquí: se {milestones.length === 1 ? 'añade' : 'añaden'}</li>}
          {notes.map((n) => <li key={n} className="error">{n}</li>)}
        </ul>
        {conflicts.length > 0 && (
          <>
            <fieldset>
              <legend>{conflicts.length === 1 ? 'Qué hago con lo que ya tienes' : 'Para todo lo que ya existe'}</legend>
              <div className="chips">
                {CHOICES.map((o) => (
                  <label key={o.id}>
                    <input
                      type="radio"
                      name="all"
                      checked={all === o.id}
                      onChange={() => setChoices(new Map(conflicts.map((c) => [c.date, o.id])))}
                    />
                    <span>{o.label}</span>
                  </label>
                ))}
              </div>
              {conflicts.some((c) => c.incoming.photos.length > 0) && (
                <p className="hint">Si reemplazas o unes, también se añaden las fotos del archivo. Las que ya tienes no se quitan nunca.</p>
              )}
              {conflicts.length > 1 && <p className="hint">O decide uno por uno:</p>}
            </fieldset>
            {conflicts.slice(0, shown).map((c) => (
              <section className="conflict" key={c.date}>
                <h3>{longDate(c.date)}</h3>
                <div className="versions">
                  <div><h4>El actual</h4><p tabIndex={0}>{c.current}</p></div>
                  <div><h4>El del archivo</h4><p tabIndex={0}>{c.incoming.text}</p></div>
                </div>
                {conflicts.length > 1 && (
                  <div className="chips" role="radiogroup" aria-label={longDate(c.date)}>
                    {CHOICES.map((o) => (
                      <label key={o.id}>
                        <input
                          type="radio"
                          name={c.date}
                          checked={choices.get(c.date) === o.id}
                          onChange={() => setChoices((prev) => new Map(prev).set(c.date, o.id))}
                        />
                        <span>{o.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </section>
            ))}
            {conflicts.length > shown && (
              <button type="button" className="secondary" onClick={() => setShown((n) => n + PAGE)}>
                Mostrar más ({conflicts.length - shown})
              </button>
            )}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <footer>
        <p role="status">{nothing ? 'No hay nada nuevo que añadir.' : undecided > 0 ? `Falta decidir ${count(undecided)}.` : ''}</p>
        <button type="button" className="secondary" onClick={onBack}>Volver</button>
        <button type="button" className="primary" disabled={busy || nothing || undecided > 0} onClick={() => void apply()}>
          {action}
        </button>
      </footer>
    </Modal>
  )
}
