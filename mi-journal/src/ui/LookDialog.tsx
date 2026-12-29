import { LOOKS, type Look } from '../looks'
import { Art } from './Art'
import { Modal } from './Modal'

export function LookDialog({ look, onLook, onClose }: { look: Look; onLook: (look: Look) => void; onClose: () => void }) {
  return (
    <Modal title="Temas" onClose={onClose}>
      <div className="modal-body">
        <div className="looks" role="radiogroup" aria-label="Tema">
          {LOOKS.map((l) => (
            <label key={l.id}>
              <input type="radio" name="look" checked={look === l.id} onChange={() => onLook(l.id)} />
              <span className="look" data-look={l.id} aria-hidden="true">
                <Art look={l.id} />
                28
              </span>
              <b>{l.name}</b>
              <small>{l.about}</small>
            </label>
          ))}
        </div>
      </div>
    </Modal>
  )
}
