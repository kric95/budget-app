import type { BudgetData, Month } from '../types'
import { formatKr } from './money'
import { formatMonthShort, monthOf } from './months'

export type HistoryType = 'budget' | 'anchor' | 'bank' | 'correction' | 'import'

export interface HistoryEntry {
  /** Sorteringsnøgle ("YYYY-MM" eller ISO-tid). Nyeste først. */
  sortKey: string
  /** Måneden ændringen gælder fra (til gruppering). */
  month: Month
  type: HistoryType
  title: string
  note?: string
}

const kr = (n: number) => formatKr(n, { noUnit: true })

/** Afledt historik over ændringer – PLAN.md 8.3. */
export function buildHistory(data: BudgetData): HistoryEntry[] {
  const out: HistoryEntry[] = []
  const personName = (id: string) => data.settings.persons.find((p) => p.id === id)?.name ?? id
  const lineById = new Map(data.transferLines.map((l) => [l.id, l]))

  for (const post of data.posts) {
    const vs = [...post.amounts].sort((a, b) => (a.from < b.from ? -1 : 1))
    for (let i = 1; i < vs.length; i++) {
      out.push({
        sortKey: vs[i].from,
        month: vs[i].from,
        type: 'budget',
        title: `${post.name}: ${kr(vs[i - 1].monthly)} → ${kr(vs[i].monthly)} kr./md. fra ${formatMonthShort(vs[i].from)}`,
        note: vs[i].note,
      })
    }
  }

  for (const pool of data.pools) {
    const as = [...pool.anchors].sort((a, b) => (a.from < b.from ? -1 : 1))
    for (let i = 1; i < as.length; i++) {
      const a = as[i]
      const perPerson = new Map<string, number>()
      for (const [lineId, amount] of Object.entries(a.amounts)) {
        const pid = lineById.get(lineId)?.personId
        if (pid) perPerson.set(pid, (perPerson.get(pid) ?? 0) + amount)
      }
      const parts = data.settings.persons
        .filter((p) => perPerson.has(p.id))
        .map((p) => `${p.name} ${kr(perPerson.get(p.id)!)}`)
      out.push({
        sortKey: a.from,
        month: a.from,
        type: 'anchor',
        title: `Ny aftale for ${pool.name} fra ${formatMonthShort(a.from)}: ${parts.join(', ')}`,
        note: a.note,
      })
    }
  }

  for (const line of data.transferLines) {
    const vs = [...line.bankAmounts].sort((a, b) => (a.from < b.from ? -1 : 1))
    for (let i = 1; i < vs.length; i++) {
      out.push({
        sortKey: vs[i].from,
        month: vs[i].from,
        type: 'bank',
        title: `${personName(line.personId)} – ${line.name}: ${kr(vs[i - 1].amount)} → ${kr(vs[i].amount)} kr. fra ${formatMonthShort(vs[i].from)}`,
        note: vs[i].note,
      })
    }
  }

  for (const c of data.corrections) {
    out.push({
      sortKey: c.month,
      month: c.month,
      type: 'correction',
      title: c.amount < 0
        ? `Udbetaling: ${formatKr(-c.amount)} til ${personName(c.personId)} i ${formatMonthShort(c.month)}${c.settled ? ' (udbetalt)' : ''}`
        : `Engangsudligning: ${personName(c.personId)} overfører ${formatKr(c.amount)} ekstra i ${formatMonthShort(c.month)}${c.settled ? ' (afregnet)' : ''}`,
      note: c.reason,
    })
  }

  for (const imp of data.importLog) {
    out.push({
      sortKey: imp.importedAt,
      month: monthOf(imp.importedAt),
      type: 'import',
      title: `Import: ${imp.fileName} (${imp.rows} rækker, ${imp.new} nye)`,
    })
  }

  return out.sort((a, b) => (a.sortKey === b.sortKey ? 0 : a.sortKey < b.sortKey ? 1 : -1))
}
