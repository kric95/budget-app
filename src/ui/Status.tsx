import type { ReactNode } from 'react'
import { AlertOctagon, AlertTriangle, CheckCircle2, Clock, Info } from 'lucide-react'
import { formatKr, type FormatKrOptions } from '../engine/money'

export type StatusTone = 'ok' | 'warning' | 'error' | 'info' | 'pending'

const ICONS: Record<StatusTone, ReactNode> = {
  ok: <CheckCircle2 aria-hidden />,
  warning: <AlertTriangle aria-hidden />,
  error: <AlertOctagon aria-hidden />,
  info: <Info aria-hidden />,
  pending: <Clock aria-hidden />,
}

/** Status vises altid med farve + ikon + tekst. */
export function StatusChip({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <span className={`chip chip-${tone}`}>
      {ICONS[tone]}
      {children}
    </span>
  )
}

export function StatusIcon({ tone, size = 18 }: { tone: StatusTone; size?: number }) {
  const C = { ok: CheckCircle2, warning: AlertTriangle, error: AlertOctagon, info: Info, pending: Clock }[tone]
  return <C size={size} aria-hidden />
}

export function Badge({ children, tone }: { children: ReactNode; tone?: 'neutral' | 'danger' | 'warning' }) {
  return <span className={['badge', tone && `badge-${tone}`].filter(Boolean).join(' ')}>{children}</span>
}

/** Et beløb i kroner. `colored` farver positive grønne og negative røde. */
export function Amount({ kr, colored, className, ...opts }: { kr: number; colored?: boolean; className?: string } & FormatKrOptions) {
  const cls = ['amount', colored && kr > 0 && 'pos', colored && kr < 0 && 'neg', className].filter(Boolean).join(' ')
  return <span className={cls}>{formatKr(kr, opts)}</span>
}

/** Farveprik til kategorier. */
export function Dot({ color }: { color: string }) {
  return <span className="dot" style={{ background: color }} aria-hidden />
}
