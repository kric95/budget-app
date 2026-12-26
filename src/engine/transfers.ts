import type { BudgetData, ISODate, Month, PersonId, TransferLine } from '../types'
import { toOre, type Ore } from './money'
import { versionAt } from './budget'
import { expectedTransfer } from './pools'
import { csvTransactions, expectedDate, lineTiming } from './balance'

/** To overførselsbeløb regnes som ens, hvis de afviger mindre end tolerancen (standard 1 kr.) – så hele kroner er ok. */
export function sameAmount(data: BudgetData, a: Ore, b: Ore): boolean {
  return Math.abs(a - b) < toOre(data.settings.exactToleranceKr || 1)
}

/** "Sat op i banken" (øre). */
export function bankAmount(line: TransferLine, m: Month): Ore {
  const v = versionAt(line.bankAmounts, m)
  return v ? toOre(v.amount) : 0
}

/** "Modtaget": sum af transferLine-allocations for linjen i måned m (øre), eller null hvis ingen. */
export function received(data: BudgetData, lineId: string, m: Month): Ore | null {
  let sum = 0
  let found = false
  for (const tx of data.transactions) {
    for (const a of tx.allocations) {
      if (a.kind === 'transferLine' && a.lineId === lineId && a.month === m) {
        sum += toOre(a.amount)
        found = true
      }
    }
  }
  return found ? sum : null
}

export interface ActualTransfer {
  amount: Ore
  source: 'received' | 'assumed'
}

export function actualTransfer(data: BudgetData, line: TransferLine, m: Month): ActualTransfer {
  const r = received(data, line.id, m)
  return r === null ? { amount: bankAmount(line, m), source: 'assumed' } : { amount: r, source: 'received' }
}

/** Skal være − faktisk. + = har overført for lidt, − = har overført for meget (øre). */
export function deviation(data: BudgetData, line: TransferLine, m: Month): Ore {
  return expectedTransfer(data, line.id, m) - actualTransfer(data, line, m).amount
}

export function linesOf(data: BudgetData, personId: PersonId): TransferLine[] {
  return data.transferLines.filter((l) => l.personId === personId).sort((a, b) => a.order - b.order)
}

/** Uafregnede ekstra-overførsler (positive engangsudligninger) for personen i måned m (øre). */
export function openCorrections(data: BudgetData, personId: PersonId, m: Month): Ore {
  return data.corrections
    .filter((c) => c.personId === personId && c.month === m && !c.settled && c.amount > 0)
    .reduce((s, c) => s + toOre(c.amount), 0)
}

/**
 * Uafregnede udbetalinger (negative engangsudligninger) til personen i måned m (øre, positivt tal).
 * En udbetaling overføres fra budgetkontoen til personen – den ændrer ikke personens faste overførsel.
 */
export function openPayouts(data: BudgetData, personId: PersonId, m: Month): Ore {
  return data.corrections
    .filter((c) => c.personId === personId && c.month === m && !c.settled && c.amount < 0)
    .reduce((s, c) => s - toOre(c.amount), 0)
}

/** Anbefalet samlet overførsel for personen i måned m (øre): faste overførsler + ekstra-overførsler. */
export function personExpected(data: BudgetData, personId: PersonId, m: Month): Ore {
  const lines = linesOf(data, personId).reduce((s, l) => s + expectedTransfer(data, l.id, m), 0)
  return lines + openCorrections(data, personId, m)
}

export type TransferStatusKind = 'fix' | 'differs' | 'received' | 'missing' | 'pending' | 'assumed'

export interface TransferStatus {
  kind: TransferStatusKind
  expected: Ore
  bank: Ore
  received: Ore | null
  /** fix: skal være − sat op. differs: modtaget − sat op. Ellers 0. */
  diff: Ore
}

/**
 * Status for en overførsel i måned m – PLAN.md 10.3 (Overblik, punkt 4), første regel der passer.
 * Tilføjelse: måneder før importstart vises som "antaget" (de kommer fra Excel, ikke fra banken),
 * og "ikke modtaget" kræver, at importen dækker måneden (seneste CSV-dato ≥ den 5. i måneden).
 */
export function transferStatus(
  data: BudgetData,
  line: TransferLine,
  m: Month,
  today: ISODate,
  lastCsvDate: ISODate | null,
): TransferStatus {
  const expected = expectedTransfer(data, line.id, m)
  const bank = bankAmount(line, m)
  const rec = received(data, line.id, m)
  const base = { expected, bank, received: rec }
  // Allerede modtaget: vurdér det modtagne beløb (den faste overførsel kan først rettes fra næste måned)
  if (rec !== null) {
    if (sameAmount(data, rec, bank) && sameAmount(data, rec, expected)) return { ...base, kind: 'received', diff: 0 }
    return { ...base, kind: 'differs', diff: rec - (!sameAmount(data, rec, bank) ? bank : expected) }
  }
  if (!sameAmount(data, expected, bank)) return { ...base, kind: 'fix', diff: expected - bank }
  if (m < data.settings.importStartDate.slice(0, 7)) return { ...base, kind: 'assumed', diff: 0 }
  const cur = today.slice(0, 7)
  // Forventet dato ud fra lært timing; ligger den før første importerede postering, kan vi ikke vide det
  const when = expectedDate(m, lineTiming(data, line.id) ?? { day: 1, monthOffset: 0 })
  const firstCsv = csvTransactions(data)[0]?.date ?? null
  if (firstCsv && when < firstCsv) return { ...base, kind: 'assumed', diff: 0 }
  const covered = lastCsvDate !== null && lastCsvDate >= `${m}-05`
  const due = m < cur || (m === cur && Number(today.slice(8, 10)) >= 5)
  if (bank > 0 && due && covered) return { ...base, kind: 'missing', diff: 0 }
  return { ...base, kind: 'pending', diff: 0 }
}
