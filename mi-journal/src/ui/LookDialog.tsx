import { capitalize, MONTHS } from '../dates'
import { LOOKS, type LookChoice } from '../looks'
import { Art } from './Art'
import { Modal } from './Modal'

interface Props {
  choice: LookChoice
  onChoose: (choice: LookChoice) => void
  onClose: () => void
}

export function LookDialog({ choice, onChoose, onClose }: Props) {
  return (
    <Modal title="Temas" onClose={onClose}>
      <div className="modal-body">
        <div className="looks" role="radiogroup" aria-label="Tema">
          <label className="auto">
            <input type="radio" name="look" checked={choice === 'auto'} onChange={() => onChoose('auto')} />
            <span className="year" aria-hidden="true">
              {MONTHS.map((m, i) => <span key={m} className="look" data-look={LOOKS[i].id}>{m[0].toUpperCase()}</span>)}
            </span>
            <b>Cada mes el suyo</b>
            <small>El tema cambia solo al cambiar de mes. O elige uno para tenerlo siempre:</small>
          </label>
          {LOOKS.map((l, i) => (
            <label key={l.id}>
              <input type="radio" name="look" checked={choice === l.id} onChange={() => onChoose(l.id)} />
              <span className="look" data-look={l.id} aria-hidden="true">
                <Art look={l.id} />
                28
              </span>
              <b>{l.name}</b>
              <small>{MONTHS[i] && <>{capitalize(MONTHS[i])}. </>}{l.about}</small>
            </label>
          ))}
        </div>
      </div>
    </Modal>
  )
}
