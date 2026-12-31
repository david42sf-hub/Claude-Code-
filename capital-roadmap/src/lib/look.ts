export type Look = 'glass' | 'solid'

const KEY = 'trading-capital-roadmap:look'

/** A convenience of this browser only: storage may be missing, and glass is the default. */
export function savedLook(): Look {
  try {
    return localStorage.getItem(KEY) === 'solid' ? 'solid' : 'glass'
  } catch {
    return 'glass'
  }
}

export function applyLook(look: Look) {
  document.documentElement.dataset.look = look
}

export function chooseLook(look: Look) {
  applyLook(look)
  try {
    localStorage.setItem(KEY, look)
  } catch {
    // The choice still holds until the page is closed.
  }
}
