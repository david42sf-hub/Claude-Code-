import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { roadmap } from '../achievements'
import { flush } from '../autosave'
import { deleteDay, filled, undeleteDay } from '../db'
import { addSheets, firstDay, kindOf, longDate, monthOf, sheetAs, todayKey, type DayKey, type SheetKey, type SheetKind } from '../dates'
import { keepLook, lookOf, paint, savedLook } from '../looks'
import { termsOf } from '../search'
import { copyReminder, makeCopy, remindLater } from '../copy'
import { SaveError } from '../save'
import { BackupDialog, madeText } from './BackupDialog'
import { Art } from './Art'
import { Calendar } from './Calendar'
import { Editor } from './Editor'
import { ExportDialog } from './ExportDialog'
import { Icon } from './Icon'
import { LookDialog } from './LookDialog'
import { ImportDialog } from './ImportDialog'
import { Modal } from './Modal'
import { SearchResults } from './SearchResults'
import { RoadDialog } from './RoadDialog'
import { YearDialog } from './YearDialog'

const KINDS: { id: SheetKind; label: string }[] = [
  { id: 'dia', label: 'Día' },
  { id: 'mes', label: 'Mes' },
  { id: 'anio', label: 'Año' },
]
const TURN = {
  dia: ['Día anterior', 'Día siguiente'],
  mes: ['Hoja del mes anterior', 'Hoja del mes siguiente'],
  anio: ['Hoja del año anterior', 'Hoja del año siguiente'],
}

export interface Toast {
  text: string
  action?: string
  run?: () => Promise<void>
}

export function App() {
  const [today, setToday] = useState(todayKey)
  const [{ date, dir }, setOpen] = useState<{ date: SheetKey; dir: number }>({ date: today, dir: 0 })
  const [month, setMonth] = useState(monthOf(today))
  const [query, setQuery] = useState('')
  const [look, setLook] = useState(savedLook)
  const [dialog, setDialog] = useState<'importar' | 'descargar' | 'copia' | 'temas' | 'borrar' | 'año' | 'logros' | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [copying, setCopying] = useState(false)
  // Se vuelve a mirar al cambiar el día, al hacer una copia o al cerrar el aviso.
  const [copyCheck, setCopyCheck] = useState(0)
  const reminder = useLiveQuery(() => copyReminder(), [today, copyCheck, dialog])
  /** Último día abierto: al volver de la hoja del mes o del año se regresa a él. */
  const lastDay = useRef<DayKey>(today)
  const kind = kindOf(date)
  const sheets = KINDS.map((k) => ({ ...k, key: k.id === kind ? date : sheetAs(k.id, date, [lastDay.current, today]) }))
  const written = useLiveQuery(() => filled(sheets.slice(1).map((s) => s.key)), [date])
  const wins = useLiveQuery(async () => (await roadmap()).shown.length)
  const sheet = useRef<HTMLElement>(null)

  const deferred = useDeferredValue(query)
  const terms = useMemo(() => termsOf(deferred), [deferred])

  const openDay = useCallback((key: SheetKey) => {
    if (kindOf(key) === 'dia') lastDay.current = key
    setOpen((o) => (key === o.date ? o : { date: key, dir: key < o.date ? -1 : 1 }))
    setMonth((m) => (m.startsWith(key) ? m : monthOf(firstDay(key))))
  }, [])

  // El "hoy" cambia a medianoche. Al volver a la app otro día se abre el día nuevo,
  // pero nunca se cambia de hoja mientras se está escribiendo.
  useEffect(() => {
    const check = () => {
      const now = todayKey()
      if (now !== today) setToday(now)
      return now
    }
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const now = check()
      if (now !== today && date === today && !dialog) openDay(now)
    }
    const timer = setInterval(check, 30_000)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [today, date, dialog, openDay])

  useEffect(() => {
    if (!toast?.run) return
    const timer = setTimeout(() => setToast(null), 30_000)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => paint(look, month), [look, month])

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  async function openDialog(which: 'importar' | 'descargar' | 'copia' | 'logros') {
    if (await flush()) setDialog(which)
    else setToast({ text: 'Lo último que escribiste aún no se ha podido guardar.' })
  }

  async function copyNow() {
    setCopying(true)
    try {
      await flush()
      setToast({ text: madeText(await makeCopy()) })
    } catch (e) {
      console.error(e)
      setToast({ text: e instanceof SaveError ? e.message : 'No se pudo crear la copia. Tus textos siguen intactos; prueba otra vez.' })
    }
    setCopying(false)
    setCopyCheck((n) => n + 1)
  }

  /** Abre un día desde lejos (el año, un recuerdo) y lleva la vista al principio de su hoja. */
  function goToDay(day: SheetKey) {
    setDialog(null)
    openDay(day)
    requestAnimationFrame(() => sheet.current?.scrollIntoView({ block: 'start' }))
  }

  async function removeDay() {
    setDialog(null)
    try {
      await flush()
      const removed = await deleteDay(date)
      setToast({
        text: `Borrado: ${longDate(date).toLowerCase()}`,
        action: 'Deshacer',
        run: async () => {
          await flush()
          await undeleteDay(removed)
          openDay(date)
        },
      })
    } catch (e) {
      console.error(e)
      setToast({ text: 'No se pudo borrar.' })
    }
  }

  const shownToast: Toast | null =
    toast ??
    (needRefresh
      ? {
          text: 'Hay una versión nueva de la app.',
          action: 'Actualizar',
          run: async () => {
            await flush()
            await updateServiceWorker(true)
          },
        }
      : null)

  return (
    <div className="app">
      <aside className="cover">
        <p className="brand">Mi journal</p>
        <div className="cover-actions">
          <button type="button" onClick={() => void openDialog('importar')}>
            <Icon name="upload" /> Importar
          </button>
          <button type="button" onClick={() => void openDialog('descargar')}>
            <Icon name="download" /> Descargar
          </button>
          <button type="button" onClick={() => void openDialog('copia')}>
            <Icon name="shield" /> Copia
          </button>
          <button type="button" onClick={() => setDialog('temas')}>
            <Icon name="palette" /> Temas
          </button>
        </div>
        <div className="search" role="search">
          <Icon name="search" />
          <input
            id="buscar"
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Buscar en lo escrito"
            aria-label="Buscar en lo escrito"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          />
          {query && (
            <button type="button" className="round" onClick={() => setQuery('')} aria-label="Quitar la búsqueda">
              <Icon name="close" />
            </button>
          )}
        </div>
        {terms.length > 0 ? (
          <SearchResults key={deferred} query={deferred} selected={date} onOpen={openDay} />
        ) : (
          <Calendar
            month={month}
            onMonth={setMonth}
            today={today}
            selected={date}
            onYear={() => setDialog('año')}
            onDay={(day) => {
              openDay(day)
              requestAnimationFrame(() => sheet.current?.scrollIntoView({ block: 'nearest' }))
            }}
          />
        )}
        <button type="button" className="to-road" onClick={() => void openDialog('logros')}>
          <Icon name="trophy" /> Mis logros
          {!!wins && <b>{wins}<span className="sr"> encontrados</span></b>}
          <Icon name="right" />
        </button>
        {reminder && (
          <div className="reminder">
            <p>{reminder}</p>
            <button type="button" className="link" onClick={() => void copyNow()} disabled={copying}>
              {copying ? 'Preparando…' : 'Hacer copia'}
            </button>
            <button
              type="button"
              className="round"
              aria-label="Recordármelo en una semana"
              title="Recordármelo en una semana"
              onClick={() => {
                remindLater()
                setCopyCheck((n) => n + 1)
              }}
            >
              <Icon name="close" />
            </button>
          </div>
        )}
        <Art look={lookOf(look, month)} />
      </aside>

      <main ref={sheet}>
        <nav className="turn" aria-label="Cambiar de hoja">
          <div className="kinds" role="group" aria-label="Qué hoja">
            {sheets.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={s.id === kind}
                aria-label={`${s.label}: ${longDate(s.key).toLowerCase()}${written?.has(s.key) ? ', con contenido' : ''}`}
                onClick={() => openDay(s.key)}
              >
                {s.label}
                {written?.has(s.key) && <i aria-hidden="true" />}
              </button>
            ))}
          </div>
          <button type="button" className="round" onClick={() => openDay(addSheets(date, -1))} aria-label={TURN[kind][0]} title={TURN[kind][0]}>
            <Icon name="left" />
          </button>
          <button type="button" className="pill" onClick={() => openDay(today)} disabled={date === today}>
            {date === today ? 'Hoy' : <><span className="wide">Ir a </span>hoy</>}
          </button>
          <button type="button" className="round" onClick={() => openDay(addSheets(date, 1))} aria-label={TURN[kind][1]} title={TURN[kind][1]}>
            <Icon name="right" />
          </button>
        </nav>
        <Editor key={date} date={date} dir={dir} terms={terms} isNow={today.startsWith(date)} onOpen={goToDay} onDelete={() => setDialog('borrar')} onToast={setToast} />
      </main>

      {dialog === 'importar' && <ImportDialog onClose={() => setDialog(null)} onRoad={() => setDialog('logros')} />}
      {dialog === 'descargar' && <ExportDialog date={date} onClose={() => setDialog(null)} />}
      {dialog === 'copia' && <BackupDialog onClose={() => setDialog(null)} />}
      {dialog === 'año' && (
        <YearDialog
          year={Number(month.slice(0, 4))}
          today={today}
          onDay={goToDay}
          onMonth={(m) => {
            setMonth(m)
            setDialog(null)
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'logros' && <RoadDialog onOpen={goToDay} onClose={() => setDialog(null)} />}
      {dialog === 'temas' && (
        <LookDialog
          choice={look}
          onChoose={(next) => {
            setLook(next)
            keepLook(next)
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'borrar' && (
        <Modal title={kind === 'dia' ? '¿Borrar este día?' : '¿Borrar esta hoja?'} small onClose={() => setDialog(null)}>
          <div className="modal-body">
            <p>
              {kind === 'dia'
                ? `Se borrará todo lo del ${longDate(date).toLowerCase()}, también sus fotos si las tiene.`
                : `Se borrará solo la hoja del ${kind === 'mes' ? `mes, ${longDate(date).toLowerCase()}` : longDate(date).toLowerCase()}, con sus fotos si las tiene. Los días no se tocan.`}{' '}
              Podrás deshacerlo justo después.
            </p>
          </div>
          <footer>
            <button type="button" className="secondary" onClick={() => setDialog(null)}>Cancelar</button>
            <button type="button" className="primary" onClick={() => void removeDay()}>Borrar {kind === 'dia' ? 'día' : 'hoja'}</button>
          </footer>
        </Modal>
      )}

      <div className="toasts" role="status">
        {shownToast && (
          <div className="toast">
            <p>{shownToast.text}</p>
            {shownToast.action && (
              <button
                type="button"
                className="link"
                onClick={async () => {
                  try {
                    await shownToast.run?.()
                    setToast(null)
                  } catch (e) {
                    console.error(e)
                    setToast({ ...shownToast, text: 'No se pudo completar. Prueba otra vez.' })
                  }
                }}
              >
                {shownToast.action}
              </button>
            )}
            <button
              type="button"
              className="round"
              aria-label="Cerrar aviso"
              onClick={() => (toast ? setToast(null) : setNeedRefresh(false))}
            >
              <Icon name="close" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
