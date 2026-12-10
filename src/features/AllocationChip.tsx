import type { Allocation, BudgetData } from '../types'
import { Dot } from '../ui'

/** Tekst + farve for et kategori-mål. */
export function allocationLabel(data: BudgetData, a: Allocation): { label: string; color?: string } {
  switch (a.kind) {
    case 'post': {
      const p = data.posts.find((x) => x.id === a.postId)
      const c = data.categories.find((x) => x.id === p?.categoryId)
      return { label: p?.name ?? a.postId, color: c?.color }
    }
    case 'transferLine': {
      const l = data.transferLines.find((x) => x.id === a.lineId)
      const person = data.settings.persons.find((p) => p.id === l?.personId)?.name
      return { label: l ? `${person} – ${l.name}` : a.lineId, color: '#12B76A' }
    }
    case 'correction': {
      const c = data.corrections.find((x) => x.id === a.correctionId)
      const person = data.settings.persons.find((p) => p.id === c?.personId)?.name
      return { label: `${c && c.amount < 0 ? 'Udbetaling' : 'Engangsudligning'}${person ? ` (${person})` : ''}`, color: '#0086C9' }
    }
    case 'ignore':
      return { label: 'Ignoreret' }
  }
}

export function AllocationChip({ data, allocation }: { data: BudgetData; allocation: Allocation }) {
  const { label, color } = allocationLabel(data, allocation)
  return (
    <span className="chip" title={label}>
      {color && <Dot color={color} />}
      <span className="chip-text">{label}</span>
    </span>
  )
}

/** Alle allocations som chips; tom = "Kræver dig". */
export function AllocationChips({ data, allocations }: { data: BudgetData; allocations: Allocation[] }) {
  if (allocations.length === 0) return <span className="chip chip-warning">Kræver dig</span>
  if (allocations.length > 2)
    return (
      <span className="row" style={{ gap: 4 }}>
        <AllocationChip data={data} allocation={allocations[0]} />
        <span className="chip">+{allocations.length - 1}</span>
      </span>
    )
  return (
    <span className="row" style={{ gap: 4 }}>
      {allocations.map((a, i) => <AllocationChip key={i} data={data} allocation={a} />)}
    </span>
  )
}
