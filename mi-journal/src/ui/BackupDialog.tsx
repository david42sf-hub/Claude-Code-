import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { flush } from '../autosave'
import { parseBackup, planRestore, type RestorePlan } from '../backup'
import { lastCopyDay, makeCopy } from '../copy'
import { allDays, db } from '../db'
import { countSheets, dayMonthYear, kindOf } from '../dates'
import { countMilestones } from '../milestones'
import { SaveError } from '../save'
import { Icon } from './Icon'
import { MergeFlow } from './MergeFlow'
import { Modal } from './Modal'

interface Opened {
  name: string
  total: number
  mixed: boolean
  unreadable: number
  plan: RestorePlan
}

export const madeText = (name: string) =>
  `Copia hecha: busca ${name} donde se guardan tus descargas y pásala también a otro sitio, como la nube o tu correo.`

export function BackupDialog({ onClose }: { onClose: () => void }) {
  const total = useLiveQuery(async () => (await allDays()).map((d) => d.date))
  const milestones = useLiveQuery(() => db.milestones.count()) ?? 0
  const [last, setLast] = useState(lastCopyDay)
  const [made, setMade] = useState('')
  const [opened, setOpened] = useState<Opened | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  async function backUp() {
    setError('')
    setBusy(true)
    try {
      setMade(await makeCopy())
      setLast(lastCopyDay())
    } catch (e) {
      console.error(e)
      setError(e instanceof SaveError ? e.message : 'No se pudo crear la copia. Tus textos siguen intactos; prueba otra vez.')
    }
    setBusy(false)
  }

  async function open(file: File) {
    setError('')
    try {
      const { days, milestones, unreadable } = parseBackup(await file.text())
      await flush()
      setOpened({ name: file.name, total: days.length, mixed: days.some((d) => kindOf(d.date) !== 'dia'), unreadable, plan: await planRestore(days, milestones) })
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
        mixed={opened.mixed}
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
          {total === undefined ? ' ' : total.length + milestones === 0 ? 'Todavía no hay nada guardado.' : `Tienes ${countSheets(total)} con contenido${milestones ? ` y ${countMilestones(milestones)}` : ''}.`}{' '}
          {last && `Última copia: ${dayMonthYear(last)}.`}
        </p>
        <div className="actions">
          <button type="button" className="primary" onClick={() => void backUp()} disabled={!(total?.length || milestones) || busy}>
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
        {made && !error && <p role="status">{madeText(made)}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
