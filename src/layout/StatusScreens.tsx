import { AlertOctagon, LogOut, RefreshCw } from 'lucide-react'
import { Button, Card, Skeleton } from '../ui'
import type { LoadState } from '../state/DataContext'

export function LoadingScreen() {
  return (
    <div className="app" aria-busy="true" aria-label="Henter data">
      <aside className="sidebar">
        <Skeleton height={32} style={{ marginBottom: 24 }} />
        {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} height={20} style={{ margin: '10px 0' }} />)}
      </aside>
      <div className="main">
        <div className="content stack">
          <Skeleton height={28} width={220} />
          <div className="tiles">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={96} />)}
          </div>
          <Skeleton height={240} />
        </div>
      </div>
    </div>
  )
}

export function ErrorScreen({ state, onRetry, onLogout }: {
  state: Extract<LoadState, { kind: 'error' }>
  onRetry: () => void
  onLogout: () => void
}) {
  return (
    <div className="center-page">
      <Card className="card-pad connect-card stack" role="alert">
        <div className="row" style={{ color: 'var(--danger)' }}>
          <AlertOctagon aria-hidden />
          <h1 style={{ fontSize: 20, color: 'var(--text)' }}>{state.title}</h1>
        </div>
        {state.details.length > 0 && (
          <ul className="muted" style={{ margin: 0, paddingLeft: 20 }}>
            {state.details.map((d, i) => <li key={i} style={{ wordBreak: 'break-word' }}>{d}</li>)}
          </ul>
        )}
        <div className="row">
          {state.retryable && <Button variant="primary" icon={<RefreshCw size={16} />} onClick={onRetry}>Prøv igen</Button>}
          <Button variant="ghost" icon={<LogOut size={16} />} onClick={onLogout}>Skift forbindelse</Button>
        </div>
      </Card>
    </div>
  )
}
