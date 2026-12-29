import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { flush } from '../autosave'
import { applyRestore, parseBackup, planRestore, toBackup, type Choice, type RestorePlan, type RestoreResult } from '../backup'
import { allDays } from '../db'
import { dayMonthYear, longDate, todayKey, type DayKey } from '../dates'
import { saveFile, SaveError } from '../save'
import { countDays } from './ExportDialog'
import { Icon } from './Icon'
import { Modal } from './Modal'

const LAST = 'mi-journal:ultima-copia'
const CHOICES: { id: Choice; label: string }[] = [
  { id: 'conservar', label: 'Conservar el actual' },
  { id: 'reemplazar', label: 'Reemplazarlo' },
  { id: 'unir', label: 'Unir los dos' },
]
const PAGE = 30

interface Opened {
  name: string
  total: number
  unreadable: number
  plan: RestorePlan
}

export function BackupDialog({ onClose }: { onClose: () => void }) {
  const total = useLiveQuery(async () => (await allDays()).length)
  const [last, setLast] = useState(() => localStorage.getItem(LAST))
  const [opened, setOpened] = useState<Opened | null>(null)
  const [choices, setChoices] = useState<Map<DayKey, Choice>>(new Map())
  const [shown, setShown] = useState(PAGE)
  const [result, setResult] = useState<RestoreResult | null>(null)
  const [undone, setUndone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  async function backUp() {
    setError('')
    try {
      const today = todayKey()
      const json = toBackup(await allDays())
      await saveFile(new Blob([json], { type: 'application/json' }), `journal_copia_${today}.json`)
      localStorage.setItem(LAST, today)
      setLast(today)
    } catch (e) {
      console.error(e)
      setError(e instanceof SaveError ? e.message : 'No se pudo crear la copia. Tus textos siguen intactos; prueba otra vez.')
    }
  }

  async function open(file: File) {
    setError('')
    try {
      const { days, unreadable } = parseBackup(await file.text())
      await flush()
      setChoices(new Map())
      setShown(PAGE)
      setOpened({ name: file.name, total: days.length, unreadable, plan: await planRestore(days) })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo.')
    }
  }

  async function restore() {
    setBusy(true)
    setError('')
    try {
      setResult(await applyRestore(opened!.plan, choices))
    } catch (e) {
      console.error(e)
      setError('No se pudo restaurar. No se ha cambiado nada en tu journal.')
    }
    setBusy(false)
  }

  if (result) {
    const lines = [
      result.added && `${countDays(result.added)} ${result.added === 1 ? 'añadido' : 'añadidos'}`,
      result.joined && `${countDays(result.joined)} con los dos textos unidos`,
      result.replaced && `${countDays(result.replaced)} ${result.replaced === 1 ? 'reemplazado' : 'reemplazados'}`,
      result.kept && `${countDays(result.kept)} como ${result.kept === 1 ? 'estaba' : 'estaban'}`,
    ].filter(Boolean)
    const changed = result.added + result.joined + result.replaced > 0
    return (
      <Modal title={undone ? 'Restauración deshecha' : 'Copia restaurada'} onClose={onClose}>
        <div className="modal-body">
          {undone ? (
            <p>Tu journal está como antes de restaurar.</p>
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

  if (opened) {
    const { plan } = opened
    const undecided = plan.conflicts.filter((c) => !choices.has(c.date)).length
    const all = CHOICES.find((o) => plan.conflicts.length > 0 && plan.conflicts.every((c) => choices.get(c.date) === o.id))?.id
    const nothing = plan.fresh.length === 0 && plan.conflicts.length === 0
    return (
      <Modal title="Restaurar una copia" onClose={onClose}>
        <div className="modal-body">
          <p className="big">El archivo trae {countDays(opened.total)}</p>
          <p className="hint file">{opened.name}</p>
          <ul className="summary">
            {plan.fresh.length > 0 && <li>{countDays(plan.fresh.length)} que no tienes aquí: se {plan.fresh.length === 1 ? 'añade' : 'añaden'}</li>}
            {plan.same > 0 && <li>{countDays(plan.same)} {plan.same === 1 ? 'igual' : 'iguales'} a lo que ya tienes: no {plan.same === 1 ? 'cambia' : 'cambian'}</li>}
            {plan.conflicts.length > 0 && <li>{countDays(plan.conflicts.length)} que ya {plan.conflicts.length === 1 ? 'existe' : 'existen'} con otro texto: tú decides</li>}
            {opened.unreadable > 0 && <li className="error">{opened.unreadable} {opened.unreadable === 1 ? 'elemento del archivo no se puede leer y se omitirá' : 'elementos del archivo no se pueden leer y se omitirán'}</li>}
          </ul>
          {plan.conflicts.length > 0 && (
            <>
              <fieldset>
                <legend>{plan.conflicts.length === 1 ? 'Qué hago con ese día' : 'Para todos los que ya existen'}</legend>
                <div className="chips">
                  {CHOICES.map((o) => (
                    <label key={o.id}>
                      <input
                        type="radio"
                        name="all"
                        checked={all === o.id}
                        onChange={() => setChoices(new Map(plan.conflicts.map((c) => [c.date, o.id])))}
                      />
                      <span>{o.label}</span>
                    </label>
                  ))}
                </div>
                {plan.conflicts.length > 1 && <p className="hint">O decide día por día:</p>}
              </fieldset>
              {plan.conflicts.slice(0, shown).map((c) => (
                <section className="conflict" key={c.date}>
                  <h3>{longDate(c.date)}</h3>
                  <div className="versions">
                    <div><h4>El actual</h4><p tabIndex={0}>{c.current}</p></div>
                    <div><h4>El del archivo</h4><p tabIndex={0}>{c.incoming.text}</p></div>
                  </div>
                  {plan.conflicts.length > 1 && (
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
              {plan.conflicts.length > shown && (
                <button type="button" className="secondary" onClick={() => setShown((n) => n + PAGE)}>
                  Mostrar más días ({plan.conflicts.length - shown})
                </button>
              )}
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer>
          <p role="status">
            {nothing ? 'No hay nada que restaurar.' : undecided > 0 ? `Falta decidir ${countDays(undecided)}.` : ''}
          </p>
          <button type="button" className="secondary" onClick={() => setOpened(null)}>Volver</button>
          <button type="button" className="primary" disabled={busy || nothing || undecided > 0} onClick={() => void restore()}>
            Restaurar
          </button>
        </footer>
      </Modal>
    )
  }

  return (
    <Modal title="Copia de seguridad" onClose={onClose}>
      <div className="modal-body">
        <p>
          Lo que escribes vive solo en este dispositivo. Descarga una copia de vez en cuando y guárdala en otro sitio: con
          ella puedes recuperar todo o llevarlo a otro equipo.
        </p>
        <p className="hint">
          {total === undefined ? ' ' : total === 0 ? 'Todavía no hay nada escrito.' : `Tienes ${countDays(total)} con texto.`}{' '}
          {last && `Última copia: ${dayMonthYear(last)}.`}
        </p>
        <div className="actions">
          <button type="button" className="primary" onClick={() => void backUp()} disabled={!total}>
            <Icon name="download" /> Descargar copia
          </button>
          <button type="button" className="secondary" onClick={() => input.current!.click()}>Restaurar una copia…</button>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="Archivo de copia"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void open(file)
            }}
          />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
