import type { ReactNode } from 'react'
import { AlertOctagon, AlertTriangle, ArrowRight, Info } from 'lucide-react'
import { Card } from './Card'
import { Button } from './Button'

export type Severity = 'error' | 'action' | 'warning' | 'info'

const ICON = { error: AlertOctagon, action: ArrowRight, warning: AlertTriangle, info: Info }

interface Props {
  severity: Severity
  title: ReactNode
  body?: ReactNode
  primary?: { label: string; onClick: () => void }
  secondary?: { label: string; onClick: () => void }
  extra?: { label: string; onClick: () => void }
}

export function ActionCard({ severity, title, body, primary, secondary, extra }: Props) {
  const I = ICON[severity]
  return (
    <Card className={`action-card ${severity}`}>
      <div className="ac-icon"><I size={18} aria-hidden /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="ac-title">{title}</div>
        {body && <div className="ac-body">{body}</div>}
        {(primary || secondary || extra) && (
          <div className="ac-buttons">
            {primary && <Button variant="primary" size="sm" onClick={primary.onClick}>{primary.label}</Button>}
            {secondary && <Button variant="ghost" size="sm" onClick={secondary.onClick}>{secondary.label}</Button>}
            {extra && <button type="button" className="link-btn" style={{ alignSelf: 'center' }} onClick={extra.onClick}>{extra.label}</button>}
          </div>
        )}
      </div>
    </Card>
  )
}
