import { useId, useState } from 'react'
import { AREAS, areaOf, type Area } from '../achievements'
import type { Milestone } from '../db'
import { dayMonthYear, isSheetKey, kindOf, todayKey } from '../dates'
import { KINDS, type Kind } from '../milestones'
import { Icon } from './Icon'
import { Modal } from './Modal'

export type MilestoneInput = Omit<Milestone, 'id' | 'hidden' | 'createdAt'>
type Draft = Omit<MilestoneInput, 'area' | 'tags'> & { area: Area | ''; tags: string }

/** Lo que se dejó a medias al cerrar la ventana sin guardar ni cancelar: al volver a abrirla, sigue ahí. */
const drafts = new Map<string, Draft>()

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const blank = (): Draft => ({ title: '', date: todayKey(), text: '', kind: 'logro', importance: 5, stars: 0, top: false, tags: '', area: '' })

interface Props {
  /** El que se edita; sin él, es uno nuevo. */
  milestone?: Milestone
  onSave: (input: MilestoneInput) => Promise<void>
  onClose: () => void
}

export function MilestoneForm({ milestone, onSave, onClose }: Props) {
  const id = milestone?.id ?? ''
  const form = useId()
  const [draft, setDraft] = useState<Draft>(() => drafts.get(id) ?? (milestone ? { ...milestone, tags: milestone.tags.join(', ') } : blank()))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (change: Partial<Draft>) => {
    const next = { ...draft, ...change }
    drafts.set(id, next)
    setDraft(next)
  }

  async function save() {
    const title = draft.title.trim()
    const text = draft.text.trim()
    if (!title) return setError('Ponle un título.')
    if (!isSheetKey(draft.date)) return setError('Elige una fecha.')
    setError('')
    setBusy(true)
    try {
      await onSave({
        title, text, date: draft.date, kind: draft.kind, importance: draft.importance, stars: draft.stars, top: draft.top,
        area: draft.area || areaOf(`${title} ${text}`),
        tags: [...new Set(draft.tags.split(',').map((t) => t.trim()).filter(Boolean))],
      })
      drafts.delete(id)
      onClose()
    } catch (e) {
      console.error(e)
      setError('No se pudo guardar. Lo que has escrito sigue aquí; prueba otra vez.')
      setBusy(false)
    }
  }

  return (
    <Modal title={milestone ? 'Editar' : 'Añadir logro'} onClose={onClose}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="modal-body">
          <div className="fields flat">
            <label className="whole">
              Título *
              <input autoFocus type="text" autoComplete="off" maxLength={200} placeholder="¿Qué pasó?" value={draft.title} onChange={(e) => set({ title: e.target.value })} />
            </label>
            <label className="whole">
              Descripción
              <textarea rows={4} placeholder="Cuéntalo con detalle…" value={draft.text} onChange={(e) => set({ text: e.target.value })} />
            </label>
            {milestone && kindOf(milestone.date) !== 'dia' ? (
              // Un hito de un mes o un año enteros no cabe en un selector de día.
              <label>
                Fecha
                <input type="text" readOnly value={dayMonthYear(draft.date)} />
              </label>
            ) : (
              <label>
                Fecha *
                <input type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} />
              </label>
            )}
            <label>
              Tipo *
              <select value={draft.kind} onChange={(e) => set({ kind: e.target.value as Kind })}>
                {(Object.keys(KINDS) as Kind[]).map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}
              </select>
            </label>
          </div>
          <div className="level">
            <h3 id={`${form}-nivel`}>Importancia</h3>
            <div className="dots" role="radiogroup" aria-labelledby={`${form}-nivel`}>
              {LEVELS.map((n) => (
                <label key={n} className={n <= draft.importance ? 'on' : undefined}>
                  <input type="radio" name="importancia" aria-label={`${n} de 10`} checked={draft.importance === n} onChange={() => set({ importance: n })} />
                </label>
              ))}
              <span>{draft.importance ? `${draft.importance}/10` : 'Sin indicar'}</span>
            </div>
            <div className="stars" role="group" aria-label="Estrellas">
              {[1, 2, 3].map((n) => (
                // Pulsar otra vez la última la quita.
                <button
                  key={n}
                  type="button"
                  className={n <= draft.stars ? 'on' : undefined}
                  aria-label={n === 1 ? '1 estrella' : `${n} estrellas`}
                  aria-pressed={draft.stars === n}
                  onClick={() => set({ stars: draft.stars === n ? n - 1 : n })}
                >
                  <Icon name="personal" />
                </button>
              ))}
            </div>
          </div>
          <label className="as-top">
            <input type="checkbox" checked={draft.top} onChange={(e) => set({ top: e.target.checked })} />
            <span><Icon name="medal" /> {draft.top ? 'Marcado como TOP' : 'Marcar como TOP'}</span>
          </label>
          <div className="fields flat">
            <label>
              Etiquetas
              <input type="text" autoComplete="off" placeholder="Separadas por comas" value={draft.tags} onChange={(e) => set({ tags: e.target.value })} />
            </label>
            <label>
              Tema
              <select value={draft.area} onChange={(e) => set({ area: e.target.value as Area | '' })}>
                {!milestone && <option value="">Según lo que escribas</option>}
                {(Object.keys(AREAS) as Area[]).map((a) => <option key={a} value={a}>{AREAS[a]}</option>)}
              </select>
            </label>
          </div>
        </div>
        <footer>
          {error && <p className="error" role="alert">{error}</p>}
          <button
            type="button"
            className="secondary"
            onClick={() => {
              drafts.delete(id)
              onClose()
            }}
          >
            Cancelar
          </button>
          <button type="submit" className="primary" disabled={busy}>{milestone ? 'Guardar' : 'Añadir'}</button>
        </footer>
      </form>
    </Modal>
  )
}
