import { Printer } from 'lucide-react'
import { useState } from 'react'
import { buildReport } from '../domain/report'
import { saveFile } from '../lib/saveFile'
import { useAccount } from '../state/account'
import { Button } from './ui'

/** Downloads everything in the app as one PDF, ready to print. */
export function ReportButton({ className = '' }: { className?: string }) {
  const { workspace, ledger, today, calendarDay, isDemo } = useAccount()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const download = async () => {
    setBusy(true)
    setError(null)
    try {
      const { renderReport } = await import('../lib/reportPdf')
      const pdf = renderReport(buildReport(workspace, ledger, today, isDemo, calendarDay))
      setError(await saveFile(`${isDemo ? 'DEMO-' : ''}capital-roadmap-report-${calendarDay}.pdf`, pdf))
    } catch (cause) {
      console.error(cause)
      setError('The report could not be created. Reload and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`grid gap-1.5 ${className}`}>
      <Button onClick={download} disabled={busy}>
        <Printer size={15} aria-hidden /> Download PDF
      </Button>
      {error && (
        <p role="alert" className="max-w-60 text-sm text-down">
          {error}
        </p>
      )}
    </div>
  )
}
