/** Temas de la app. Los colores y letras de cada uno están en looks.css; los dibujos, en ui/Art.tsx. */
export const LOOKS = [
  // Los doce primeros van en orden: uno para cada mes, de enero a diciembre.
  { id: 'camino', name: 'Mi camino', about: 'La gráfica que sube es una montaña, con la cruz en la cima y las cuerdas del ring al pie.' },
  { id: 'amor', name: 'Amor', about: 'Atardecer en el mar, con golondrinas.' },
  { id: 'pista', name: 'Pista', about: 'La calle vacía del atleta antes de la salida.' },
  { id: 'fe', name: 'Fe', about: 'La luz del amanecer detrás de la cruz.' },
  { id: 'estoico', name: 'Estoico', about: 'Mármol y columnas, la Atenas de Sócrates.' },
  { id: 'sonador', name: 'Soñador', about: 'Un camino bajo las estrellas.' },
  { id: 'guerrero', name: 'Guerrero', about: 'El casco y el escudo de un espartano.' },
  { id: 'ring', name: 'Ring', about: 'Tu esquina, los guantes colgados y letra de cartel de pelea.' },
  { id: 'apertura', name: 'Apertura', about: 'La pantalla del trader antes de que abra el mercado. Siempre oscuro.' },
  { id: 'tradicion', name: 'Tradición', about: 'Un libro encuadernado, verde y dorado, de los que se heredan.' },
  { id: 'caballero', name: 'Caballero', about: 'Espadas cruzadas y un escudo con la cruz.' },
  { id: 'belen', name: 'Belén', about: 'La estrella de la Navidad sobre el pueblo dormido.' },
  { id: 'meses', name: 'Colores', about: 'Sin dibujo: solo un color distinto cada mes.' },
] as const
export type Look = (typeof LOOKS)[number]['id']
/** 'auto': cada mes trae su propio tema. */
export type LookChoice = Look | 'auto'

/** El tema que se ve en un mes 'AAAA-MM'. */
export const lookOf = (choice: LookChoice, month: string): Look =>
  choice === 'auto' ? LOOKS[Number(month.slice(5)) - 1].id : choice

const KEY = 'mi-journal:tema-elegido'

export function savedLook(): LookChoice {
  const saved = localStorage.getItem(KEY)
  return LOOKS.find((l) => l.id === saved)?.id ?? 'auto'
}

/** Pinta la app con un tema y pone la barra del sistema del mismo color. */
export function paint(choice: LookChoice, month: string) {
  const root = document.documentElement
  root.dataset.look = lookOf(choice, month)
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

export function keepLook(choice: LookChoice) {
  try {
    localStorage.setItem(KEY, choice)
  } catch {
    // Sin espacio: el tema vale para esta visita.
  }
}
