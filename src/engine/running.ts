import type { BudgetData, Month, Post } from '../types'
import { toOre, type Ore } from './money'
import { monthRange } from './months'
import { postMonthly } from './budget'

export interface RunningMonth {
  month: Month
  budget: Ore
  /** Indbetalinger (positive allocations) */
  deposits: Ore
  /** Træk (positivt tal) */
  charges: Ore
  /** Saldo efter måneden */
  balance: Ore
}

export interface RunningBalance {
  from: Month
  months: RunningMonth[]
  budget: Ore
  deposits: Ore
  charges: Ore
  /** + = overskud (der er betalt mere ind end brugt), − = mangler */
  balance: Ore
}

/** Løbende saldo for en udgift fra post.runningFrom til og med `to` (øre). */
export function runningBalance(data: BudgetData, post: Post, to: Month): RunningBalance | null {
  if (!post.runningFrom || to < post.runningFrom) return null
  const months = monthRange(post.runningFrom, to)
  const dep = new Map<Month, Ore>()
  const chg = new Map<Month, Ore>()
  for (const tx of data.transactions)
    for (const a of tx.allocations) {
      if (a.kind !== 'post' || a.postId !== post.id || a.month < post.runningFrom || a.month > to) continue
      const o = toOre(a.amount)
      if (o > 0) dep.set(a.month, (dep.get(a.month) ?? 0) + o)
      else chg.set(a.month, (chg.get(a.month) ?? 0) - o)
    }
  let bal = 0
  const rows = months.map((m) => {
    const budget = postMonthly(post, m)
    const deposits = dep.get(m) ?? 0
    const charges = chg.get(m) ?? 0
    bal += budget + deposits - charges
    return { month: m, budget, deposits, charges, balance: bal }
  })
  return {
    from: post.runningFrom,
    months: rows,
    budget: rows.reduce((s, r) => s + r.budget, 0),
    deposits: rows.reduce((s, r) => s + r.deposits, 0),
    charges: rows.reduce((s, r) => s + r.charges, 0),
    balance: bal,
  }
}
