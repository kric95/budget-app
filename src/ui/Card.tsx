import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={['card', className].filter(Boolean).join(' ')} {...rest}>
      {children}
    </div>
  )
}

export function CardHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="card-header">
      <h2>{title}</h2>
      <div className="spacer" />
      {children}
    </div>
  )
}

export function StatTile({ label, value, sub, tone, children }: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: 'warning' | 'danger'
  children?: ReactNode
}) {
  return (
    <Card className={['tile', tone].filter(Boolean).join(' ')}>
      <div className="tile-label">{label}</div>
      <div className="tile-value">{value}</div>
      {sub && <div className="tile-sub">{sub}</div>}
      {children}
    </Card>
  )
}

export function ProgressBar({ value, max, tone, label }: { value: number; max: number; tone?: 'warning' | 'danger'; label?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <div className={['progress', tone].filter(Boolean).join(' ')} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div style={{ width: `${pct}%` }} />
    </div>
  )
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Skeleton({ width = '100%', height = 16, style }: { width?: number | string; height?: number | string; style?: CSSProperties }) {
  return <div className="skeleton" aria-hidden="true" style={{ width, height, ...style }} />
}
