import type { BudgetData } from '../types'
import type { ComboOption } from '../ui'
import { Dot } from '../ui'

/** Aktive udgifter som søgbare valg, grupperet efter kategori. */
export function postOptions(data: BudgetData, includeArchived = true): ComboOption[] {
  const cats = [...data.categories].sort((a, b) => a.order - b.order)
  const active = cats.flatMap((c) =>
    data.posts
      .filter((p) => p.categoryId === c.id && !p.archived)
      .sort((a, b) => a.order - b.order)
      .map((p) => ({ value: p.id, label: p.name, group: c.name, prefix: <Dot color={c.color} /> })),
  )
  if (!includeArchived) return active
  const archived = cats.flatMap((c) =>
    data.posts
      .filter((p) => p.categoryId === c.id && p.archived)
      .map((p) => ({ value: p.id, label: p.name, group: 'Ophørte udgifter', prefix: <Dot color={c.color} />, hint: c.name })),
  )
  return [...active, ...archived]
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
        .filter((c) => !c.settled && c.amount > 0)
        .map((c) => ({
          value: `corr:${c.id}`,
          label: `${data.settings.persons.find((p) => p.id === c.personId)?.name ?? c.personId}: ${c.reason}`,
          group: 'Åbne engangsudligninger',
        })),
    )
}

/** Åbne udbetalinger (negative engangsudligninger) til udgående posteringer. */
export function payoutOptions(data: BudgetData): ComboOption[] {
  return data.corrections
    .filter((c) => !c.settled && c.amount < 0)
    .map((c) => ({
      value: c.id,
      label: `${data.settings.persons.find((p) => p.id === c.personId)?.name ?? c.personId}: ${c.reason}`,
      hint: `${new Intl.NumberFormat('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(-c.amount)} kr.`,
      group: 'Åbne udbetalinger',
    }))
}
