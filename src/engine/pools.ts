import type { BudgetData, Month, Pool, PoolAnchor, PersonId } from '../types'
import { toOre, roundKrOre, type Ore } from './money'
import { poolBudget, versionAt } from './budget'
import { addMonths } from './months'

export function findPool(data: BudgetData, poolId: string): Pool | undefined {
  return data.pools.find((p) => p.id === poolId)
}

/** Den aktive aftale (sidste anchor med from <= m). */
export function activeAnchor(pool: Pool, m: Month): PoolAnchor | undefined {
  return versionAt(pool.anchors, m)
}

/** Den anden person end r i aftalen (falder tilbage til husstandens personer). */
export function otherPerson(data: BudgetData, anchor: PoolAnchor): PersonId | undefined {
  const r = anchor.roundPersonId
  return (
    Object.keys(anchor.changeShares).find((k) => k !== r) ??
    data.settings.persons.find((p) => p.id !== r)?.id
  )
}

export function anchorAmountsOre(anchor: PoolAnchor): Record<string, Ore> {
  const out: Record<string, Ore> = {}
  for (const [k, v] of Object.entries(anchor.amounts)) out[k] = toOre(v)
  return out
}

/**
 * Fordeler en budgetændring `delta` (øre) efter aftalens regel, givet de hidtidige beløb `prev`.
 * Returnerer de nye beløb pr. linje. Se PLAN.md 5.4.
 */
export function applyRuleDelta(
  data: BudgetData,
  pool: Pool,
  anchor: PoolAnchor,
  prev: Record<string, Ore>,
  delta: Ore,
): Record<string, Ore> {
  if (delta === 0) return prev
  const r = anchor.roundPersonId
  const o = otherPerson(data, anchor)
  const lineR = pool.defaultLines[r]
  const lineO = o !== undefined ? pool.defaultLines[o] : undefined
  const share = anchor.changeShares[r] ?? 0
  const prevR = prev[lineR] ?? 0
  let newR = prevR + share * delta
  newR = share > 0 && share < 1 ? roundKrOre(newR) : Math.round(newR)
  const result = { ...prev }
  result[lineR] = newR
  const rest = delta - (newR - prevR)
  if (lineO !== undefined) result[lineO] = (prev[lineO] ?? 0) + rest
  else result[lineR] = newR + rest // ingen anden person: alt lander hos r
  return result
}

/** Puljens beløb pr. overførselslinje i måned m (øre). Iterativt fra aftalens startmåned. */
export function poolAmounts(data: BudgetData, poolId: string, m: Month): Record<string, Ore> {
  const pool = findPool(data, poolId)
  if (!pool) return {}
  const anchor = activeAnchor(pool, m)
  if (!anchor) return {}
  let cur = anchorAmountsOre(anchor)
  let prevBudget = poolBudget(data, poolId, anchor.from)
  for (let mm = addMonths(anchor.from, 1); mm <= m; mm = addMonths(mm, 1)) {
    const b = poolBudget(data, poolId, mm)
    cur = applyRuleDelta(data, pool, anchor, cur, b - prevBudget)
    prevBudget = b
  }
  return cur
}

/** "Skal være" for en overførselslinje i måned m (øre). */
export function expectedTransfer(data: BudgetData, lineId: string, m: Month): Ore {
  let sum = 0
  for (const pool of data.pools) sum += poolAmounts(data, pool.id, m)[lineId] ?? 0
  return sum
}

export interface PoolControlIssue {
  poolId: string
  from: Month
  /** sum(anchor.amounts) − poolBudget(from), i øre. Negativ = mangler. */
  diff: Ore
}

/** Aftaler, hvor summen ikke passer med puljens budget (POOL_CONTROL). */
export function poolControlIssues(data: BudgetData): PoolControlIssue[] {
  const out: PoolControlIssue[] = []
  for (const pool of data.pools) {
    for (const a of pool.anchors) {
      const sum = Object.values(a.amounts).reduce((s, v) => s + toOre(v), 0)
      const diff = sum - poolBudget(data, pool.id, a.from)
      if (diff !== 0) out.push({ poolId: pool.id, from: a.from, diff })
    }
  }
  return out
}
