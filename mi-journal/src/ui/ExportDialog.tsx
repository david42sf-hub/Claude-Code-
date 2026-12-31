import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { allDays } from '../db'
import { capitalize, countPhotos, countSheets, firstDay, isDayKey, kindOf, lastDay, longDate, monthName, monthOf, todayKey, type DayKey, type SheetKey } from '../dates'
import { baseName, exportDays, fileName, FORMATS, isPlain, pick, type Format, type Selection } from '../export'
import { saveFile, SaveError } from '../save'
import { Calendar } from './Calendar'
import { Modal } from './Modal'

const KINDS: { id: Selection['kind']; label: string }[] = [
  { id: 'dia', label: 'El día abierto' },
  { id: 'marcados', label: 'Varios días' },
  { id: 'rango', label: 'Un rango' },
  { id: 'mes', label: 'Un mes' },
  { id: 'anio', label: 'Un año' },
  { id: 'todo', label: 'Todo' },
]

export function ExportDialog({ date, onClose }: { date: SheetKey; onClose: () => void }) {
  const days = useLiveQuery(allDays)
  const [kind, setKind] = useState<Selection['kind']>('dia')
  const [marked, setMarked] = useState<Set<DayKey>>(new Set())
  const [markMonth, setMarkMonth] = useState(monthOf(firstDay(date)))
  const [from, setFrom] = useState(firstDay(date.slice(0, 7)))
  const [to, setTo] = useState(lastDay(date))
  const [month, setMonth] = useState(monthOf(firstDay(date)))
  const [year, setYear] = useState(date.slice(0, 4))
  const [format, setFormat] = useState<Format>('pdf')
  const [zip, setZip] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)

  const group = (key: (d: SheetKey) => string) => {
    const groups = new Map<string, SheetKey[]>()
    for (const { date } of days ?? []) groups.set(key(date), [...(groups.get(key(date)) ?? []), date])
    return [...groups].reverse()
  }
  const months = useMemo(() => group(monthOf).filter(([m]) => kindOf(m) === 'mes'), [days])
  const years = useMemo(() => group((d) => d.slice(0, 4)), [days])
  const pickedMonth = months.some(([m]) => m === month) ? month : (months[0]?.[0] ?? '')
  const pickedYear = years.some(([y]) => y === year) ? year : (years[0]?.[0] ?? '')

  const selection: Selection = {
    dia: { kind: 'dia' as const, date },
    marcados: { kind: 'marcados' as const, dates: marked },
    rango: { kind: 'rango' as const, from, to },
    mes: { kind: 'mes' as const, month: pickedMonth },
    anio: { kind: 'anio' as const, year: pickedYear },
    todo: { kind: 'todo' as const },
  }[kind]
  const chosen = pick(days ?? [], selection)
  const backwards = kind === 'rango' && from > to
  const incomplete = kind === 'rango' && !(isDayKey(from) && isDayKey(to))
  const photos = chosen.reduce((n, d) => n + d.photoCount, 0)
  const loose = photos > 0 && isPlain(format)
  const canZip = chosen.length > 1 || loose
  const asZip = zip && canZip
  const base = baseName(chosen, selection)

  let note: string
  if (!days) note = 'Leyendo tus días…'
  else if (days.length === 0) note = 'Todavía no hay nada guardado.'
  else if (incomplete) note = 'Elige las dos fechas del rango.'
  else if (backwards) note = 'La fecha inicial es posterior a la final.'
  else if (kind === 'marcados' && marked.size === 0) note = 'Marca uno o más días con punto.'
  else if (chosen.length === 0) note = kind === 'dia' ? 'La hoja abierta está en blanco.' : 'No hay nada guardado en esas fechas.'
  else note = countSheets(chosen.map((d) => d.date)) + (photos ? `, ${countPhotos(photos)}` : '')

  async function run() {
    setMessage(null)
    setBusy('Preparando…')
    await new Promise((r) => setTimeout(r, 30)) // deja pintar el aviso antes del trabajo pesado
    try {
      const file = await exportDays(chosen, base, format, asZip, (n) => setBusy(`Preparando ${n} de ${chosen.length}…`))
      setBusy('Guardando el archivo…')
      await saveFile(file.blob, file.name)
      setMessage({
        text:
          `Listo: ${file.name}` +
          (file.missing.length
            ? `. El PDF no puede dibujar estos símbolos y los muestra como □: ${file.missing.slice(0, 12).join(' ')}. En los demás formatos salen bien.`
            : ''),
      })
    } catch (e) {
      console.error(e)
      setMessage({
        text: e instanceof SaveError ? e.message : 'No se pudo crear el archivo. Tus textos siguen intactos; prueba otra vez o con menos días.',
        error: true,
      })
    }
    setBusy(null)
  }

  return (
    <Modal title="Descargar mis datos" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run()
        }}
        onChange={() => setMessage(null)}
      >
        <div className="modal-body">
          <fieldset>
            <legend>Qué días</legend>
            <div className="chips">
              {KINDS.map((k) => (
                <label key={k.id}>
                  <input type="radio" name="kind" checked={kind === k.id} onChange={() => setKind(k.id)} />
                  <span>{k.id === 'dia' && kindOf(date) !== 'dia' ? 'La hoja abierta' : k.label}</span>
                </label>
              ))}
            </div>
            {kind === 'dia' && <p className="hint">{longDate(date)}</p>}
            {kind === 'marcados' && (
              <Calendar
                month={markMonth}
                onMonth={setMarkMonth}
                today={todayKey()}
                marked={marked}
                onDay={(d) => {
                  setMessage(null)
                  setMarked((prev) => {
                    const next = new Set(prev)
                    if (!next.delete(d)) next.add(d)
                    return next
                  })
                }}
              />
            )}
            {kind === 'rango' && (
              <div className="fields">
                <label>Desde <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
                <label>Hasta <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
              </div>
            )}
            {kind === 'mes' && months.length > 0 && (
              <div className="fields">
                <label>
                  Mes
                  <select value={pickedMonth} onChange={(e) => setMonth(e.target.value)}>
                    {months.map(([m, n]) => <option key={m} value={m}>{monthName(m)} ({countSheets(n)})</option>)}
                  </select>
                </label>
              </div>
            )}
            {kind === 'anio' && years.length > 0 && (
              <div className="fields">
                <label>
                  Año
                  <select value={pickedYear} onChange={(e) => setYear(e.target.value)}>
                    {years.map(([y, n]) => <option key={y} value={y}>{y} ({countSheets(n)})</option>)}
                  </select>
                </label>
              </div>
            )}
          </fieldset>
          <fieldset>
            <legend>Formato</legend>
            <div className="chips">
              {FORMATS.map((f) => (
                <label key={f.id}>
                  <input type="radio" name="format" checked={format === f.id} onChange={() => setFormat(f.id)} />
                  <span>{f.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {canZip && !backwards && (
            <fieldset>
              <legend>Cómo</legend>
              <div className="chips">
                <label>
                  <input type="radio" name="zip" checked={!zip} onChange={() => setZip(false)} />
                  <span>Un solo archivo</span>
                </label>
                <label>
                  <input type="radio" name="zip" checked={zip} onChange={() => setZip(true)} />
                  <span>ZIP con un archivo por {chosen.every((d) => kindOf(d.date) === 'dia') ? 'día' : 'hoja'}</span>
                </label>
              </div>
              {loose && (
                <p className="hint">Este formato es solo texto: las fotos van en una carpeta dentro del ZIP. En un solo archivo no se incluyen.</p>
              )}
            </fieldset>
          )}
        </div>
        <footer>
          <p role="status" className={message?.error ? 'error' : undefined}>
            {busy ?? message?.text ?? (
              <>
                {capitalize(note)}
                {chosen.length > 0 && !backwards && <span className="file">{fileName(base, format, asZip)}</span>}
              </>
            )}
          </p>
          <button type="submit" className="primary" disabled={!!busy || chosen.length === 0 || backwards || incomplete}>
            Descargar
          </button>
        </footer>
      </form>
    </Modal>
  )
}
