import type { Post } from '../types'
import type { TransferStatus } from '../engine/transfers'
import { formatOre } from '../engine/money'
import type { StatusTone } from './Status'

const SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

/** "Hver md." / "Kvartalsvis · mar jun sep dec" */
export function scheduleLabel(post: Post): string {
  if (post.schedule.type === 'monthly') return 'Hver md.'
  const ms = [...post.schedule.months].sort((a, b) => a - b)
  const kind = { 1: 'Årligt', 2: 'Halvårligt', 4: 'Kvartalsvis' }[ms.length] ?? `${ms.length} gange årligt`
  return `${kind} · ${ms.map((m) => SHORT[m - 1]).join(' ')}`
}

export function transferStatusLabel(s: TransferStatus): { tone: StatusTone; label: string } {
  switch (s.kind) {
    case 'fix':
      return { tone: 'warning', label: `Skal rettes (${formatOre(s.diff, { sign: true })})` }
    case 'differs':
      return { tone: 'warning', label: 'Afviger' }
    case 'received':
      return { tone: 'ok', label: 'Modtaget' }
    case 'missing':
      return { tone: 'warning', label: 'Ikke modtaget' }
    case 'assumed':
      return { tone: 'pending', label: 'Antaget' }
    case 'pending':
      return { tone: 'pending', label: 'Afventer' }
  }
}
