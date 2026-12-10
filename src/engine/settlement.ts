import type { BudgetData, ISODate, Month, PersonId } from '../types'
import { roundKrOre, toOre, type Ore } from './money'
import { makeMonth, monthOf, yearMonths } from './months'
import { deviation } from './transfers'

export interface LineSettlement {
  lineId: string
  personId: PersonId
  /** Afvigelse pr. måned (12 tal, øre). + = for lidt, − = for meget. */
  months: Ore[]
  toDate: Ore
  fullYear: Ore
}

export interface PersonSettlement {
  personId: PersonId
  toDate: Ore
  fullYear: Ore
  /** Allerede udlignet via engangsudligninger/udbetalinger knyttet til årets måneder (øre, samme fortegn som afvigelsen). */
  settled: Ore
  /** fullYear − settled */
  remaining: Ore
}

export interface SettlementProposal {
  personId: PersonId
  month: Month
  /** Samme fortegn som afvigelsen, afrundet til hele kroner (øre). */
  amount: Ore
  reason: string
}

export interface YearSettlement {
  year: number
  lines: LineSettlement[]
  persons: PersonSettlement[]
  proposals: SettlementProposal[]
}

/** Årsopgørelse – se PLAN.md 5.8. */
export function yearSettlement(data: BudgetData, year: number, today: ISODate): YearSettlement {
  const months = yearMonths(year)
  const cur = monthOf(today)
  const lines: LineSettlement[] = [...data.transferLines]
    .sort((a, b) => a.order - b.order)
    .map((line) => {
      const devs = months.map((m) => deviation(data, line, m))
      const toDate = months.reduce((s, m, i) => (m <= cur ? s + devs[i] : s), 0)
      return {
        lineId: line.id,
        personId: line.personId,
        months: devs,
        toDate,
        fullYear: devs.reduce((s, d) => s + d, 0),
      }
    })
  const persons = data.settings.persons.map((p) => {
    const own = lines.filter((l) => l.personId === p.id)
    const fullYear = own.reduce((s, l) => s + l.fullYear, 0)
    const settled = data.corrections
      .filter((c) => c.personId === p.id && c.appliesTo && Number(c.appliesTo.slice(0, 4)) === year)
      .reduce((s, c) => s + toOre(c.amount), 0)
    return {
      personId: p.id,
      toDate: own.reduce((s, l) => s + l.toDate, 0),
      fullYear,
      settled,
      remaining: fullYear - settled,
    }
  })
  const proposals = persons
    .map((p) => ({
      personId: p.personId,
      month: makeMonth(year + 1, 1),
      amount: roundKrOre(p.remaining),
      reason: `Udligning af ${year}`,
    }))
    .filter((p) => p.amount !== 0)
  return { year, lines, persons, proposals }
}
