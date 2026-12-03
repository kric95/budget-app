import type { BudgetData } from '../types'
import type { ComboOption } from '../ui'
import { Dot } from '../ui'

/** Aktive udgifter som søgbare valg, grupperet efter kategori. */
export function postOptions(data: BudgetData, includeArchived = false): ComboOption[] {
  const cats = [...data.categories].sort((a, b) => a.order - b.order)
  return cats.flatMap((c) =>
    data.posts
      .filter((p) => p.categoryId === c.id && (includeArchived || !p.archived))
      .sort((a, b) => a.order - b.order)
      .map((p) => ({ value: p.id, label: p.name, group: c.name, prefix: <Dot color={c.color} /> })),
  )
}

export function lineOptions(data: BudgetData): ComboOption[] {
  return [...data.transferLines]
    .sort((a, b) => a.order - b.order)
    .map((l) => {
      const person = data.settings.persons.find((p) => p.id === l.personId)?.name ?? l.personId
      return { value: `line:${l.id}`, label: `${person} – ${l.name}`, group: 'Faste overførsler' }
    })
    .concat(
      data.corrections
        .filter((c) => !c.settled)
        .map((c) => ({
          value: `corr:${c.id}`,
          label: `${data.settings.persons.find((p) => p.id === c.personId)?.name ?? c.personId}: ${c.reason}`,
          group: 'Åbne engangsudligninger',
        })),
    )
}
