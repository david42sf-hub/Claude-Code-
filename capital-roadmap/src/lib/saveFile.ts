interface HostedDownloads {
  save(request: { filename: string; data: string | Blob }): Promise<unknown>
}
interface HostedRuntime {
  use(name: 'downloads'): Promise<HostedDownloads | null>
}

/**
 * Offers a file to the user. Returns an error message, or null when the file
 * was handed over (or the user chose not to save it).
 */
export async function saveFile(filename: string, data: string | Blob): Promise<string | null> {
  const hosted = (window as { claude?: Partial<HostedRuntime> }).claude
  if (typeof hosted?.use === 'function') {
    try {
      const downloads = await hosted.use('downloads')
      if (!downloads) return 'This view cannot save files. Open the page on claude.ai in a browser.'
      await downloads.save({ filename, data })
      return null
    } catch (error) {
      const code = (error as { code?: string }).code
      return code === 'declined' ? null : `The file was not saved (${code ?? 'unknown error'}).`
    }
  }
  const type = filename.endsWith('.csv') ? 'text/csv' : 'application/json'
  const blob = data instanceof Blob ? data : new Blob([data], { type: `${type};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
  return null
}
