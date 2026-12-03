import type { BudgetData, Month, Post } from '../types'
import { toOre, type Ore } from './money'
import { makeMonth, monthRange, yearOf } from './months'

/** Trukket på posten i måned m (øre). Positiv = trukket; tilbagebetalinger trækker fra. */
export function paid(data: BudgetData, postId: string, m: Month): Ore {
  let sum = 0
  for (const tx of data.transactions)
    for (const a of tx.allocations)
      if (a.kind === 'post' && a.postId === postId && a.month === m) sum += toOre(a.amount)
  return -sum + 0
}

/** Trukket på posten i perioden [from, to] (øre). */
export function paidRange(data: BudgetData, postId: string, from: Month, to: Month): Ore {
  let sum = 0
  for (const tx of data.transactions)
    for (const a of tx.allocations)
      if (a.kind === 'post' && a.postId === postId && a.month >= from && a.month <= to) sum += toOre(a.amount)
  return -sum + 0
}

export function paidToDate(data: BudgetData, post: Post, m: Month): Ore {
  return paidRange(data, post.id, makeMonth(yearOf(m), 1), m)
}

export function paidYear(data: BudgetData, post: Post, year: number): Ore {
  return paidRange(data, post.id, makeMonth(year, 1), makeMonth(year, 12))
}

/** Har posten mindst én allocation i måned m? */
export function hasAllocation(data: BudgetData, postId: string, m: Month): boolean {
  return data.transactions.some((tx) =>
    tx.allocations.some((a) => a.kind === 'post' && a.postId === postId && a.month === m),
  )
}

function postsInCategory(data: BudgetData, categoryId: string): Set<string> {
  return new Set(data.posts.filter((p) => p.categoryId === categoryId).map((p) => p.id))
}

/** Trukket i alt for en kategori i perioden [from, to] (øre). */
export function paidCategoryRange(data: BudgetData, categoryId: string, from: Month, to: Month): Ore {
  const ids = postsInCategory(data, categoryId)
  let sum = 0
  for (const tx of data.transactions)
    for (const a of tx.allocations)
      if (a.kind === 'post' && ids.has(a.postId) && a.month >= from && a.month <= to) sum += toOre(a.amount)
  return -sum + 0
}

export function paidCategoryToDate(data: BudgetData, categoryId: string, m: Month): Ore {
  return paidCategoryRange(data, categoryId, makeMonth(yearOf(m), 1), m)
}

export function paidCategoryYear(data: BudgetData, categoryId: string, year: number): Ore {
  return paidCategoryRange(data, categoryId, makeMonth(year, 1), makeMonth(year, 12))
}

/** Trukket pr. måned for en post i et år (12 tal, øre). */
export function paidByMonth(data: BudgetData, post: Post, year: number): Ore[] {
  return monthRange(makeMonth(year, 1), makeMonth(year, 12)).map((m) => paid(data, post.id, m))
}

export interface LastCharge {
  date: string
  month: Month
  /** Trukket beløb (positivt = træk), øre. */
  amount: Ore
}

/** Seneste allocation på posten (efter dato og seq), eller null. */
export function lastCharge(data: BudgetData, postId: string): LastCharge | null {
  let best: { date: string; seq: number; month: Month; amount: Ore } | null = null
  for (const tx of data.transactions) {
    for (const a of tx.allocations) {
      if (a.kind !== 'post' || a.postId !== postId) continue
      if (!best || tx.date > best.date || (tx.date === best.date && tx.seq > best.seq))
        best = { date: tx.date, seq: tx.seq, month: a.month, amount: -toOre(a.amount) + 0 }
    }
  }
  return best && { date: best.date, month: best.month, amount: best.amount }
}
