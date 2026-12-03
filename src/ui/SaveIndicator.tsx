import { CheckCircle2, CloudOff, Download, Loader2, RefreshCw } from 'lucide-react'
import type { SaveStatus } from '../state/saver'

interface Props {
  status: SaveStatus
  local?: boolean
  readOnly?: boolean
  onRetry?: () => void
  onDownload?: () => void
}

export function SaveIndicator({ status, local, readOnly, onRetry, onDownload }: Props) {
  if (readOnly) return <span className="save">Kun visning</span>
  if (local) {
    return status === 'dirty' ? (
      <button className="btn btn-sm btn-secondary" onClick={onDownload}>
        <Download size={16} /> Ikke gemt – hent fil
      </button>
    ) : (
      <span className="save">Lokal fil</span>
    )
  }
  switch (status) {
    case 'saved':
      return <span className="save ok"><CheckCircle2 aria-hidden /> Gemt</span>
    case 'dirty':
    case 'saving':
      return <span className="save"><Loader2 className="spin" aria-hidden /> Gemmer…</span>
    case 'error':
      return (
        <button className="btn btn-sm btn-secondary save err" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden /> Ikke gemt – prøv igen
        </button>
      )
    case 'conflict':
      return <span className="save err"><CloudOff aria-hidden /> Ikke gemt</span>
  }
}
