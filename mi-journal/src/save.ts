/**
 * Entrega un archivo a la persona. En la web normal es una descarga corriente; dentro de Claude
 * la página no puede descargar por su cuenta y hay que pedírselo al visor, que muestra una confirmación.
 */
interface ClaudeDownloads {
  save(file: { filename: string; data: Blob }): Promise<{ status: string }>
}
declare global {
  interface Window {
    claude?: { use(name: 'downloads'): Promise<ClaudeDownloads | null> }
  }
}

const inClaude = import.meta.env.MODE === 'claude'
// Se pide al abrir para que ya esté lista al pulsar «Descargar».
const viewer: Promise<ClaudeDownloads | null> = inClaude
  ? Promise.resolve(window.claude?.use('downloads') ?? null).catch(() => null)
  : Promise.resolve(null)

/** Error cuyo mensaje se puede enseñar tal cual. */
export class SaveError extends Error {}

const REASONS: Record<string, string> = {
  declined: 'No se guardó el archivo: la descarga se canceló.',
  rate_limited: 'Ya hay una descarga esperando tu confirmación. Respóndela o espera un momento y prueba otra vez.',
  host_unavailable: 'Esta app de Claude no puede guardar archivos. Actualízala o abre Mi journal desde un navegador.',
  extension_not_enabled: 'Claude no permite guardar este formato aquí. Prueba con otro.',
  too_large: 'El archivo es demasiado grande. Prueba con menos días.',
}

export async function saveFile(blob: Blob, name: string): Promise<void> {
  if (inClaude) {
    const downloads = await viewer
    if (!downloads) throw new SaveError('Aquí no se pueden guardar archivos. Abre Mi journal en claude.ai desde un navegador.')
    try {
      await downloads.save({ filename: name, data: blob })
    } catch (e) {
      const code = (e as { code?: string } | null)?.code ?? ''
      throw new SaveError(REASONS[code] ?? 'No se pudo guardar el archivo. Tus textos siguen intactos; prueba otra vez.')
    }
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
