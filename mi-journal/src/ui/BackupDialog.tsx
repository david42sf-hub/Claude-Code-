import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { flush } from '../autosave'
import { parseBackup, planRestore, toBackup, type RestorePlan } from '../backup'
import { allDays } from '../db'
import { countDays, dayMonthYear, todayKey } from '../dates'
import { saveFile, SaveError } from '../save'
import { Icon } from './Icon'
import { MergeFlow } from './MergeFlow'
import { Modal } from './Modal'

const LAST = 'mi-journal:ultima-copia'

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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  async function backUp() {
    setError('')
    setBusy(true)
    try {
      const today = todayKey()
      await saveFile(await toBackup(await allDays()), `journal_copia_${today}.json`)
      localStorage.setItem(LAST, today)
      setLast(today)
    } catch (e) {
      console.error(e)
      setError(e instanceof SaveError ? e.message : 'No se pudo crear la copia. Tus textos siguen intactos; prueba otra vez.')
    }
    setBusy(false)
  }

  async function open(file: File) {
    setError('')
    try {
      const { days, unreadable } = parseBackup(await file.text())
      await flush()
      setOpened({ name: file.name, total: days.length, unreadable, plan: await planRestore(days) })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo.')
    }
  }

  if (opened) {
    const { unreadable } = opened
    return (
      <MergeFlow
        title="Restaurar una copia"
        doneTitle="Copia restaurada"
        action="Restaurar"
        fileName={opened.name}
        total={opened.total}
        notes={unreadable ? [unreadable === 1 ? '1 elemento del archivo no se puede leer y se omitirá' : `${unreadable} elementos del archivo no se pueden leer y se omitirán`] : []}
        plan={opened.plan}
        onBack={() => setOpened(null)}
        onClose={onClose}
      />
    )
  }

  return (
    <Modal title="Copia de seguridad" onClose={onClose}>
      <div className="modal-body">
        <p>
          Lo que escribes y las fotos viven solo en este dispositivo. Descarga una copia de vez en cuando y guárdala en
          otro sitio: con ella puedes recuperar todo o llevarlo a otro equipo.
        </p>
        <p className="hint">
          {total === undefined ? ' ' : total === 0 ? 'Todavía no hay nada guardado.' : `Tienes ${countDays(total)} con contenido.`}{' '}
          {last && `Última copia: ${dayMonthYear(last)}.`}
        </p>
        <div className="actions">
          <button type="button" className="primary" onClick={() => void backUp()} disabled={!total || busy}>
            <Icon name="download" /> {busy ? 'Preparando…' : 'Descargar copia'}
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
