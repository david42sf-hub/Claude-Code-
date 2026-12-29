import { useEffect, useRef, useState } from 'react'
import { canReadPhotos, readPhoto } from '../claude'
import { db, type Photo } from '../db'
import { toBlob } from '../photos'
import { Icon } from './Icon'
import { Modal } from './Modal'
import type { Toast } from './App'

export function Picture({ photo, alt }: { photo: Photo; alt: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(toBlob(photo))
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [photo.id])
  return <img src={url || undefined} alt={alt} width={photo.width} height={photo.height} />
}

interface Props {
  photos: Photo[]
  onText: (text: string) => void
  onToast: (toast: Toast) => void
}

export function Photos({ photos, onText, onToast }: Props) {
  const [open, setOpen] = useState<string | null>(null)
  const at = photos.findIndex((p) => p.id === open)
  if (photos.length === 0) return null
  return (
    <>
      <ul className="photos" aria-label="Fotos de este día">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => setOpen(p.id)}>
              <Picture photo={p} alt={`Foto ${i + 1} de ${photos.length}`} />
            </button>
          </li>
        ))}
      </ul>
      {at >= 0 && (
        <Viewer
          key={open}
          photo={photos[at]}
          title={photos.length > 1 ? `Foto ${at + 1} de ${photos.length}` : 'Foto'}
          onStep={photos.length > 1 ? (n) => setOpen(photos[(at + n + photos.length) % photos.length].id) : undefined}
          onClose={() => setOpen(null)}
          onText={onText}
          onToast={onToast}
        />
      )}
    </>
  )
}

interface ViewerProps {
  photo: Photo
  title: string
  onStep?: (n: number) => void
  onClose: () => void
  onText: (text: string) => void
  onToast: (toast: Toast) => void
}

function Viewer({ photo, title, onStep, onClose, onText, onToast }: ViewerProps) {
  const [readable, setReadable] = useState(false)
  // null: no se ha pedido leer la foto; si no, el texto leído, que se puede corregir antes de añadirlo.
  const [text, setText] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const stop = useRef<AbortController | null>(null)

  useEffect(() => {
    let alive = true
    void canReadPhotos.then((yes) => alive && setReadable(yes))
    return () => {
      alive = false
      stop.current?.abort()
    }
  }, [])

  async function read() {
    const control = new AbortController()
    stop.current = control
    setError('')
    setText('')
    setReading(true)
    try {
      setText(await readPhoto(toBlob(photo), control.signal, (t) => !control.signal.aborted && setText(t)))
    } catch (e) {
      setText(null)
      if (!control.signal.aborted) setError(e instanceof Error ? e.message : 'No se pudo leer la foto.')
    }
    setReading(false)
  }

  async function remove() {
    try {
      await db.photos.delete(photo.id)
      onClose()
      onToast({ text: 'Foto quitada', action: 'Deshacer', run: async () => void (await db.photos.put(photo)) })
    } catch (e) {
      console.error(e)
      setError('No se pudo quitar la foto.')
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="modal-body viewer">
        <Picture photo={photo} alt={title} />
        {text !== null && (
          <label className="transcript">
            {reading ? 'Leyendo la foto…' : 'Revisa el texto antes de añadirlo'}
            <textarea value={text} readOnly={reading} rows={8} onChange={(e) => setText(e.target.value)} />
          </label>
        )}
        {readable && text === null && (
          <p className="hint">Para pasarla a texto, esta foto se envía a Claude. Solo se envía si pulsas el botón.</p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <footer className="viewer-actions">
        {text === null ? (
          <>
            {onStep && (
              <div className="steps">
                <button type="button" className="round" aria-label="Foto anterior" onClick={() => onStep(-1)}><Icon name="left" /></button>
                <button type="button" className="round" aria-label="Foto siguiente" onClick={() => onStep(1)}><Icon name="right" /></button>
              </div>
            )}
            <button type="button" className="secondary" onClick={() => void remove()}>Quitar foto</button>
            {readable && <button type="button" className="primary" onClick={() => void read()}>Pasar a texto</button>}
          </>
        ) : (
          <>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                stop.current?.abort()
                setText(null)
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="primary"
              disabled={reading || !text.trim()}
              onClick={() => {
                onText(text.trim())
                onClose()
              }}
            >
              Añadir al día
            </button>
          </>
        )}
      </footer>
    </Modal>
  )
}
