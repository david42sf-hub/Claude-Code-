import { db, type Photo } from './db'
import type { DayKey } from './dates'

const MAX_SIDE = 2000

/**
 * Prepara una foto para guardarla: la endereza y la reduce a 2000 px como mucho, en JPEG.
 * Al redibujarla se pierden los datos ocultos del original, como el lugar donde se tomó.
 */
async function prepare(file: Blob): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff' // un PNG transparente quedaría negro en JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const jpeg = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    if (!jpeg) throw new Error('sin JPEG')
    return { bytes: new Uint8Array(await jpeg.arrayBuffer()), width: canvas.width, height: canvas.height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export interface AddedPhotos {
  added: number
  /** Nombres de los archivos que este navegador no sabe abrir. */
  failed: string[]
}

/** Guarda las fotos en un día. Si el dispositivo se queda sin espacio, lanza el error de la base. */
export async function addPhotos(date: DayKey, files: File[]): Promise<AddedPhotos> {
  const failed: string[] = []
  let added = 0
  for (const file of files) {
    let ready
    try {
      ready = await prepare(file)
    } catch {
      failed.push(file.name)
      continue
    }
    await db.photos.add({ id: crypto.randomUUID(), date, createdAt: Date.now() + added, ...ready })
    added++
  }
  return { added, failed }
}

export const toBlob = (photo: Photo) => new Blob([photo.bytes as BlobPart], { type: 'image/jpeg' })
