import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  small?: boolean
}

export function Modal({ title, onClose, children, small }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={small ? 'modal small' : 'modal'}
      aria-labelledby={id}
      onCancel={(e) => {
        // El selector de archivos también emite 'cancel' y burbujea hasta aquí.
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        onClose()
      }}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <button type="button" className="round" onClick={onClose} aria-label="Cerrar">
          <Icon name="close" />
        </button>
      </header>
      {children}
    </dialog>
  )
}
