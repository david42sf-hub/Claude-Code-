import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/literata/wght.css'
import './styles.css'
import './looks.css'
import { recoverDraft, saveOnLeave } from './autosave'
import { todayKey } from './dates'
import { paint, savedLook } from './looks'
import { App } from './ui/App'

const root = createRoot(document.getElementById('root')!)

try {
  await recoverDraft()
  saveOnLeave()
  // Pide al navegador que no borre los datos si le falta espacio.
  navigator.storage?.persist?.().catch(() => {})
  paint(savedLook(), todayKey().slice(0, 7))
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
} catch (e) {
  console.error(e)
  root.render(
    <p className="fatal">
      No se puede abrir el almacenamiento de este navegador, así que nada de lo que escribas se guardaría. Suele pasar en
      ventanas privadas o con las cookies bloqueadas: abre Mi journal en una ventana normal.
    </p>,
  )
}
