/** Temas de la app. Los colores y letras de cada uno están en looks.css; los dibujos, en ui/Art.tsx. */
export const LOOKS = [
  { id: 'camino', name: 'Mi camino', about: 'La gráfica que sube es una montaña, con la cruz en la cima y las cuerdas del ring al pie.' },
  { id: 'apertura', name: 'Apertura', about: 'La pantalla del trader antes de que abra el mercado. Siempre oscuro.' },
  { id: 'ring', name: 'Ring', about: 'Tu esquina, los guantes colgados y letra de cartel de pelea.' },
  { id: 'fe', name: 'Fe', about: 'La luz del amanecer detrás de la cruz.' },
  { id: 'tradicion', name: 'Tradición', about: 'Un libro encuadernado, verde y dorado, de los que se heredan.' },
  { id: 'sonador', name: 'Soñador', about: 'Un camino bajo las estrellas.' },
  { id: 'meses', name: 'Meses', about: 'Un color distinto para cada mes del año.' },
] as const
export type Look = (typeof LOOKS)[number]['id']

const KEY = 'mi-journal:tema'

export function savedLook(): Look {
  const saved = localStorage.getItem(KEY)
  return LOOKS.find((l) => l.id === saved)?.id ?? 'camino'
}

/** Pinta la app con un tema y pone la barra del sistema del mismo color. */
export function paint(look: Look, month: string) {
  const root = document.documentElement
  root.dataset.look = look
  root.dataset.month = month.slice(5)
  const probe = document.body.appendChild(document.createElement('i'))
  probe.style.cssText = 'color:var(--cover);transition:none'
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.fillStyle = getComputedStyle(probe).color
  probe.remove()
  ctx.fillRect(0, 0, 1, 1)
  // En hexadecimal: no todos los sistemas aceptan aquí los formatos de color nuevos.
  const color = `#${[...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => m.setAttribute('content', color))
}

export function keepLook(look: Look) {
  try {
    localStorage.setItem(KEY, look)
  } catch {
    // Sin espacio: el tema vale para esta visita.
  }
}
