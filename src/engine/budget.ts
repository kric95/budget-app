import type { BudgetData, Month, Post } from '../types'
import { toOre, type Ore } from './money'
import { monthNumber, yearMonths, makeMonth, monthRange, yearOf } from './months'

/** Den sidste version med from <= m, eller undefined. Forudsætter ikke sortering. */
export function versionAt<T extends { from: Month }>(versions: readonly T[], m: Month): T | undefined {
  let best: T | undefined
  for (const v of versions) if (v.from <= m && (!best || v.from >= best.from)) best = v
  return best
}

/** Postens månedlige (udglattede) budget i måned m, i øre. */
export function postMonthly(post: Post, m: Month): Ore {
  const v = versionAt(post.amounts, m)
  return v ? toOre(v.monthly) : 0
}

/** 1 ved månedlig, ellers 12 / antal trækmåneder (kvartalsvis 3, halvårlig 6, årlig 12). */
export function chargeFactor(post: Post): number {
  if (post.schedule.type === 'monthly') return 1
  const n = post.schedule.months.length
  return n > 0 ? 12 / n : 0
}

export function isChargeMonth(post: Post, m: Month): boolean {
  if (post.chargesFrom && m < post.chargesFrom) return false
  return post.schedule.type === 'monthly' || post.schedule.months.includes(monthNumber(m))
}

/** Forventet træk i måned m (øre). */
export function expectedCharge(post: Post, m: Month): Ore {
  return isChargeMonth(post, m) ? Math.round(postMonthly(post, m) * chargeFactor(post)) : 0
}

export function postsInPool(data: BudgetData, poolId: string): Post[] {
  return data.posts.filter((p) => p.poolId === poolId)
}

/** Summen af postMonthly for alle poster i puljen (også arkiverede). */
export function poolBudget(data: BudgetData, poolId: string, m: Month): Ore {
  let sum = 0
  for (const p of data.posts) if (p.poolId === poolId) sum += postMonthly(p, m)
  return sum
}

/** Samlet månedsbudget for alle poster. */
export function totalBudget(data: BudgetData, m: Month): Ore {
  let sum = 0
  for (const p of data.posts) sum += postMonthly(p, m)
  return sum
}

export function yearBudget(post: Post, year: number): Ore {
  return yearMonths(year).reduce((s, m) => s + postMonthly(post, m), 0)
}

/** Summen af forventede træk fra januar i m's år til og med m. */
export function expectedToDate(post: Post, m: Month): Ore {
  return monthRange(makeMonth(yearOf(m), 1), m).reduce((s, mm) => s + expectedCharge(post, mm), 0)
}
