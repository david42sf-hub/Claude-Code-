import { useMemo, useRef, useState } from 'react'
import { flush } from '../autosave'
import { planRestore, type RestorePlan } from '../backup'
import { daysFromCsv, decode, detectOrder, guessColumns, parseCsv, type DateOrder, type Guess, type Table } from '../csv'
import { countSheets, dayMonthYear, kindOf, longDate } from '../dates'
import { countMilestones, KINDS, milestonesFromCsv, saveMilestones, type MilestoneFile } from '../milestones'
import { Icon } from './Icon'
import { MergeFlow } from './MergeFlow'
import { Modal } from './Modal'

interface Opened {
  name: string
  table: Table
}

/** Una muestra de cada clase de hoja y, si sobra sitio, los últimos días. */
function sampleOf<T extends { date: string }>(days: T[]): T[] {
  const last = [...days].reverse()
  const one = (['anio', 'mes', 'dia'] as const).flatMap((k) => last.find((d) => kindOf(d.date) === k) ?? [])
  return [...new Set([...one, ...last])].slice(0, 3)
}

const rows = (n: number) => `${n} ${n === 1 ? 'fila' : 'filas'}`

export function ImportDialog({ onClose, onRoad }: { onClose: () => void; onRoad: () => void }) {
  const [opened, setOpened] = useState<Opened | null>(null)
  const [dateColumn, setDateColumn] = useState(-1)
  const [placing, setPlacing] = useState<Pick<Guess, 'kind' | 'parts'>>({})
  const [raise, setRaise] = useState(true)
  const [textColumns, setTextColumns] = useState<number[]>([])
  const [chosenOrder, setOrder] = useState<DateOrder | null>(null)
  const [milestones, setMilestones] = useState<MilestoneFile | null>(null)
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof saveMilestones>> | null>(null)
  const [undone, setUndone] = useState(false)
  const [plan, setPlan] = useState<RestorePlan | null>(null)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  const hasDate = dateColumn >= 0 || !!placing.parts
  const cells = useMemo(() => opened?.table.rows.map((r) => r[dateColumn] ?? '') ?? [], [opened, dateColumn])
  const detected = useMemo(() => detectOrder(cells), [cells])
  const order = detected ?? chosenOrder
  const read = useMemo(
    () => (opened && hasDate && textColumns.length && order ? daysFromCsv(opened.table, { ...placing, date: dateColumn, text: textColumns }, order, raise) : null),
    [opened, hasDate, placing, dateColumn, textColumns, order, raise],
  )

  async function open(file: File) {
    setError('')
    try {
      const table = parseCsv(decode(await file.arrayBuffer()))
      const guess = guessColumns(table)
      setDateColumn(guess.date)
      setPlacing({ kind: guess.kind, parts: guess.parts })
      setRaise(true)
      setTextColumns(guess.text)
      setOrder(null)
      setMilestones(milestonesFromCsv(table))
      setOpened({ name: file.name, table })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo.')
    }
  }

  const notes = read
    ? [read.undated > 0 && `${rows(read.undated)} con una fecha que no se entiende: no ${read.undated === 1 ? 'se importa' : 'se importan'}`].filter((n) => n !== false)
    : []

  if (saved) {
    return (
      <Modal title={undone ? 'Deshecho' : 'Hitos importados'} onClose={onClose}>
        <div className="modal-body">
          {undone ? <p>Tu camino está como antes.</p> : (
            <>
              <ul className="summary">
                {saved.added > 0 && <li>{countMilestones(saved.added)} en tu camino</li>}
                {saved.updated > 0 && <li>{countMilestones(saved.updated)} que ya tenías, al día</li>}
              </ul>
              <p className="hint">Los tienes en «Mis logros». Tus hojas no han cambiado.</p>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer>
          {!undone && (
            <button
              type="button"
              className="secondary"
              onClick={() => saved.undo().then(() => setUndone(true), (e) => {
                console.error(e)
                setError('No se pudo deshacer. Prueba otra vez.')
              })}
            >
              Deshacer
            </button>
          )}
          {undone ? <button type="button" className="primary" onClick={onClose}>Listo</button>
            : <button type="button" className="primary" onClick={onRoad}><Icon name="trophy" /> Ver mis logros</button>}
        </footer>
      </Modal>
    )
  }

  if (opened && milestones) {
    const list = milestones.milestones
    const dates = list.map((m) => m.date).sort()
    const kinds = (Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => [KINDS[k], list.filter((m) => m.kind === k).length] as const).filter(([, n]) => n)
    return (
      <Modal title="Importar hitos" onClose={onClose}>
        <div className="modal-body">
          <p className="big">El archivo trae {countMilestones(list.length)}</p>
          <p className="hint file">{opened.name}</p>
          <p>
            Van a «Mis logros», con su fecha, su tipo y su importancia
            {list.length > 1 && `: del ${dayMonthYear(dates[0]).toLowerCase()} al ${dayMonthYear(dates.at(-1)!).toLowerCase()}`}. Tus hojas no cambian.
          </p>
          <ul className="summary">
            {kinds.map(([name, n]) => <li key={name}>{name}: {n}</li>)}
            {milestones.unreadable > 0 && <li className="error">{rows(milestones.unreadable)} sin fecha o sin título: no se {milestones.unreadable === 1 ? 'importa' : 'importan'}</li>}
          </ul>
          <button type="button" className="link plain" onClick={() => setMilestones(null)}>Prefiero guardarlos como notas en cada día</button>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer>
          <button type="button" className="secondary" onClick={() => setOpened(null)}>Volver</button>
          <button
            type="button"
            className="primary"
            onClick={() => saveMilestones(list).then(setSaved, (e) => {
              console.error(e)
              setError('No se pudo guardar. No se ha cambiado nada en tu journal.')
            })}
          >
            Añadir {countMilestones(list.length)}
          </button>
        </footer>
      </Modal>
    )
  }

  if (opened && read && plan) {
    return (
      <MergeFlow
        title="Importar notas"
        doneTitle="Notas importadas"
        action="Importar"
        fileName={opened.name}
        total={read.days.length}
        mixed={read.days.some((d) => kindOf(d.date) !== 'dia')}
        notes={notes}
        plan={plan}
        onBack={() => setPlan(null)}
        onClose={onClose}
      />
    )
  }

  if (opened) {
    const { headers } = opened.table
    return (
      <Modal title="Importar notas" onClose={onClose}>
        <div className="modal-body">
          <p className="hint file">{opened.name}: {rows(opened.table.rows.length)}</p>
          <div className="fields flat">
            <label>
              Columna de la fecha
              <select value={dateColumn} onChange={(e) => setDateColumn(Number(e.target.value))}>
                {placing.parts
                  ? <option value={-1}>{[placing.parts.year, placing.parts.month, placing.parts.day].filter((i) => i >= 0).map((i) => headers[i]).join(' + ')}</option>
                  : dateColumn < 0 && <option value={-1}>Elige una…</option>}
                {headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
              </select>
            </label>
          </div>
          {dateColumn >= 0 && detected === null && (
            <fieldset>
              <legend>Cómo se lee «{cells.find((c) => c.trim())}»</legend>
              <div className="chips">
                {([['dma', 'Día / mes / año'], ['mda', 'Mes / día / año']] as const).map(([id, label]) => (
                  <label key={id}>
                    <input type="radio" name="order" checked={chosenOrder === id} onChange={() => setOrder(id)} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {read && (read.raised > 0 || !raise) && (
            <fieldset>
              <legend>Notas del mes y del año</legend>
              <div className="chips">
                {([[true, 'En su hoja de mes o año'], [false, 'En el día de su fecha']] as const).map(([value, label]) => (
                  <label key={label}>
                    <input type="radio" name="raise" checked={raise === value} onChange={() => setRaise(value)} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend>Qué se copia en cada hoja</legend>
            <div className="chips">
              {headers.map((h, i) => i !== dateColumn && (
                <label key={i}>
                  <input
                    type="checkbox"
                    checked={textColumns.includes(i)}
                    onChange={() => setTextColumns((t) => (t.includes(i) ? t.filter((x) => x !== i) : [...t, i].sort((a, b) => a - b)))}
                  />
                  <span>{h}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {read && read.days.length > 0 && (
            <section className="preview">
              <h3>Así quedaría</h3>
              {sampleOf(read.days).map((d) => (
                <div key={d.date}>
                  <h4>{longDate(d.date)}</h4>
                  <p>{d.text}</p>
                </div>
              ))}
            </section>
          )}
          {notes.map((n) => <p key={n} className="error">{n}</p>)}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer>
          <p role="status">
            {!hasDate ? 'Elige la columna de la fecha.'
              : !order ? 'Elige cómo se leen las fechas.'
              : textColumns.length === 0 ? 'Elige al menos una columna con texto.'
              : read!.days.length === 0 ? 'No hay ninguna fila con fecha y texto en esas columnas.'
              : countSheets(read!.days.map((d) => d.date)) + ' con notas'}
          </p>
          <button type="button" className="secondary" onClick={() => setOpened(null)}>Volver</button>
          <button
            type="button"
            className="primary"
            disabled={!read?.days.length}
            onClick={async () => {
              try {
                await flush()
                setPlan(await planRestore(read!.days))
              } catch (e) {
                console.error(e)
                setError('No se pudo comparar con tu journal. Prueba otra vez.')
              }
            }}
          >
            Continuar
          </button>
        </footer>
      </Modal>
    )
  }

  return (
    <Modal title="Importar notas" onClose={onClose}>
      <div className="modal-body">
        <p>
          Trae notas de otra app con un archivo CSV: casi todas lo ofrecen en sus ajustes como «exportar». Cada nota irá al
          día de su fecha, y antes de guardar nada verás cómo queda. Si es una lista de hitos, con su importancia o sus
          estrellas, irá a «Mis logros».
        </p>
        <p className="hint">Para añadir fotos, abre el día y pulsa «Añadir foto», o pégalas o arrástralas sobre la hoja.</p>
        <div className="actions">
          <button type="button" className="primary" onClick={() => input.current!.click()}>Elegir archivo CSV…</button>
          <input
            ref={input}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
            hidden
            aria-label="Archivo CSV"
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
