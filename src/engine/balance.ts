import type { BudgetData, ISODate, Month, Transaction } from '../types'
import { toOre, type Ore } from './money'
import { addMonths, monthOf, monthRange } from './months'
import { actualTransfer } from './transfers'
import { paid } from './paid'

/** Første måned med CSV-data (måneden for importStartDate). */
export function importStartMonth(data: BudgetData): Month {
  return monthOf(data.settings.importStartDate)
}

/** Måneder med beregnet (modelleret) saldo: fra openingBalance.month til måneden før importStart. */
export function modelledMonths(data: BudgetData): Month[] {
  return monthRange(data.settings.openingBalance.month, addMonths(importStartMonth(data), -1))
}

/**
 * Beregnet månedsslut-saldo før CSV (øre). PLAN.md 5.7a:
 * slut(m) = slut(m−1) + Σ faktiske overførsler + Σ afregnede udligninger − Σ trukket.
 */
export function modelledMonthEnd(data: BudgetData): Record<Month, Ore> {
  const out: Record<Month, Ore> = {}
  let bal = toOre(data.settings.openingBalance.amount)
  for (const m of modelledMonths(data)) {
    for (const line of data.transferLines) bal += actualTransfer(data, line, m).amount
    for (const c of data.corrections) if (c.settled && c.month === m) bal += toOre(c.amount)
    for (const p of data.posts) bal -= paid(data, p.id, m)
    out[m] = bal
  }
  return out
}

/** CSV-posteringer sorteret kronologisk efter (date, seq). */
export function csvTransactions(data: BudgetData): Transaction[] {
  return data.transactions
    .filter((t) => t.source === 'nordea-csv')
    .sort((a, b) => (a.date === b.date ? a.seq - b.seq : a.date < b.date ? -1 : 1))
}

export interface BalancePoint {
  date: ISODate
  balance: Ore
}

/** Seneste faktiske saldo fra CSV, eller null. */
export function latestActualBalance(data: BudgetData): BalancePoint | null {
  const txs = csvTransactions(data).filter((t) => t.balance !== null)
  const last = txs[txs.length - 1]
  return last ? { date: last.date, balance: toOre(last.balance!) } : null
}

/** Faktisk saldo efter hver CSV-postering (kronologisk). */
export function actualBalanceSeries(data: BudgetData): BalancePoint[] {
  return csvTransactions(data)
    .filter((t) => t.balance !== null)
    .map((t) => ({ date: t.date, balance: toOre(t.balance!) }))
}

/** Faktisk månedsslut-saldo = saldoen på månedens sidste CSV-postering (øre). */
export function actualMonthEnd(data: BudgetData): Record<Month, Ore> {
  const out: Record<Month, Ore> = {}
  for (const p of actualBalanceSeries(data)) out[monthOf(p.date)] = p.balance
  return out
}

// Prognosen (forecast) laves i Fase 6.

/** Dato for seneste CSV-postering, eller null. */
export function latestCsvDate(data: BudgetData): ISODate | null {
  let last: ISODate | null = null
  for (const t of data.transactions) if (t.source === 'nordea-csv' && (last === null || t.date > last)) last = t.date
  return last
}
