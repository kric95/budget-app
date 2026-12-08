import type { BudgetData, ISODate, Month, Transaction } from '../types'
import { toOre, type Ore } from './money'
import { addMonths, daysInMonth, makeDate, monthDiff, monthOf, monthRange } from './months'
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

export interface Timing {
  /** Dag i måneden. */
  day: number
  /** Antal måneder posteringen kommer FØR den måned, den tæller for (0 eller 1). */
  monthOffset: number
}

/** Lært timing ud fra seneste CSV-allocation, der opfylder `pick` – PLAN.md 5.7c. */
function learnTiming(data: BudgetData, pick: (a: Transaction['allocations'][number]) => boolean): Timing | null {
  let best: { date: string; seq: number; t: Timing } | null = null
  for (const tx of data.transactions) {
    if (tx.source !== 'nordea-csv') continue
    for (const a of tx.allocations) {
      if (!pick(a)) continue
      if (!best || tx.date > best.date || (tx.date === best.date && tx.seq > best.seq)) {
        const offset = Math.max(0, Math.min(1, monthDiff(monthOf(tx.date), a.month)))
        best = { date: tx.date, seq: tx.seq, t: { day: Number(tx.date.slice(8, 10)), monthOffset: offset } }
      }
    }
  }
  return best?.t ?? null
}

export function postTiming(data: BudgetData, postId: string): Timing | null {
  return learnTiming(data, (a) => a.kind === 'post' && a.postId === postId)
}

export function lineTiming(data: BudgetData, lineId: string): Timing | null {
  return learnTiming(data, (a) => a.kind === 'transferLine' && a.lineId === lineId)
}

/** Forventet dato for en hændelse, der tæller for måned m. */
export function expectedDate(m: Month, t: Timing): ISODate {
  const dm = addMonths(m, -t.monthOffset)
  return makeDate(dm, Math.min(t.day, daysInMonth(dm)))
}
