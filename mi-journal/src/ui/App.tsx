import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { flush } from '../autosave'
import { deleteDay, undeleteDay } from '../db'
import { addDays, longDate, monthOf, todayKey, type DayKey } from '../dates'
import { termsOf } from '../search'
import { BackupDialog } from './BackupDialog'
import { Calendar } from './Calendar'
import { Editor } from './Editor'
import { ExportDialog } from './ExportDialog'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { SearchResults } from './SearchResults'

interface Toast {
  text: string
  action?: string
  run?: () => Promise<void>
}

export function App() {
  const [today, setToday] = useState(todayKey)
  const [date, setDate] = useState<DayKey>(today)
  const [month, setMonth] = useState(monthOf(today))
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<'descargar' | 'copia' | 'borrar' | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const sheet = useRef<HTMLElement>(null)

  const deferred = useDeferredValue(query)
  const terms = useMemo(() => termsOf(deferred), [deferred])

  const openDay = useCallback((day: DayKey) => {
    setDate(day)
    setMonth(monthOf(day))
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

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  async function openDialog(which: 'descargar' | 'copia') {
    if (await flush()) setDialog(which)
    else setToast({ text: 'Lo último que escribiste aún no se ha podido guardar.' })
  }

  async function removeDay() {
    setDialog(null)
    try {
      await flush()
      const removed = await deleteDay(date)
      if (!removed) return
      setToast({
        text: `Borrado: ${longDate(removed.date).toLowerCase()}`,
        action: 'Deshacer',
        run: async () => {
          await flush()
          await undeleteDay(removed)
          openDay(removed.date)
        },
      })
    } catch (e) {
      console.error(e)
      setToast({ text: 'No se pudo borrar el día.' })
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
          <button type="button" onClick={() => void openDialog('descargar')}>
            <Icon name="download" /> <span>Descargar</span>
          </button>
          <button type="button" onClick={() => void openDialog('copia')}>
            <Icon name="shield" /> <span>Copia<span className="wide"> de seguridad</span></span>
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
            onDay={(day) => {
              openDay(day)
              requestAnimationFrame(() => sheet.current?.scrollIntoView({ block: 'nearest' }))
            }}
          />
        )}
      </aside>

      <main ref={sheet}>
        <nav className="turn" aria-label="Cambiar de día">
          <button type="button" onClick={() => openDay(addDays(date, -1))} aria-label="Día anterior">
            <Icon name="left" /> <span>Anterior</span>
          </button>
          <button type="button" onClick={() => openDay(today)} disabled={date === today}>Ir a hoy</button>
          <button type="button" onClick={() => openDay(addDays(date, 1))} aria-label="Día siguiente">
            <span>Siguiente</span> <Icon name="right" />
          </button>
        </nav>
        <Editor key={date} date={date} terms={terms} onDelete={() => setDialog('borrar')} />
      </main>

      {dialog === 'descargar' && <ExportDialog date={date} onClose={() => setDialog(null)} />}
      {dialog === 'copia' && <BackupDialog onClose={() => setDialog(null)} />}
      {dialog === 'borrar' && (
        <Modal title="¿Borrar este día?" small onClose={() => setDialog(null)}>
          <div className="modal-body">
            <p>Se borrará todo lo escrito el {longDate(date).toLowerCase()}. Podrás deshacerlo justo después.</p>
          </div>
          <footer>
            <button type="button" className="secondary" onClick={() => setDialog(null)}>Cancelar</button>
            <button type="button" className="primary" onClick={() => void removeDay()}>Borrar día</button>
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
