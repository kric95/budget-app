import type { BudgetData, Month, Pool, PoolAnchor, PersonId } from '../types'
import { toOre, roundKrOre, type Ore } from './money'
import { poolBudget, postMonthly, versionAt } from './budget'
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

/** Puljens beløb pr. person i måned m (øre), summeret over personens linjer. */
export function poolAmountsByPerson(data: BudgetData, poolId: string, m: Month): Record<PersonId, Ore> {
  const out: Record<PersonId, Ore> = {}
  for (const [lineId, v] of Object.entries(poolAmounts(data, poolId, m))) {
    const pid = data.transferLines.find((l) => l.id === lineId)?.personId
    if (pid) out[pid] = (out[pid] ?? 0) + v
  }
  return out
}

/** Dansk forklaring af aftalens regel, fx "Ændringer deles 50/50 – Idas del afrundes til hele kroner". */
export function anchorRuleText(data: BudgetData, anchor: PoolAnchor): string {
  const name = (id: string) => data.settings.persons.find((p) => p.id === id)?.name ?? id
  const shares = data.settings.persons.map((p) => ({ id: p.id, share: anchor.changeShares[p.id] ?? 0 }))
  const full = shares.find((s) => s.share === 1)
  if (full) return `Ændringer betales af ${name(full.id)}`
  const r = anchor.changeShares[anchor.roundPersonId] ?? 0
  const rounding = r > 0 && r < 1 ? ` – ${name(anchor.roundPersonId)}s del afrundes til hele kroner` : ''
  const split = shares.every((s) => s.share === 0.5)
    ? '50/50'
    : shares.map((s) => `${name(s.id)} ${Math.round(s.share * 100)} %`).join(' / ')
  return `Ændringer deles ${split}${rounding}`
}

export interface ExplainStep {
  month: Month
  /** Ændring for linjen (øre). */
  delta: Ore
  /** Hvilke udgifter ændrede sig i måneden. */
  posts: { name: string; old: Ore; new: Ore }[]
  /** Andel som den linjes person betaler af ændringen (0–1). */
  share: number
}

export interface ExplainPool {
  poolId: string
  poolName: string
  anchorFrom: Month
  anchorNote?: string
  base: Ore
  steps: ExplainStep[]
  total: Ore
  ruleText: string
}

/** Hvordan "Skal være" for en overførsel er regnet ud i måned m – pr. fordeling. */
export function explainExpectedTransfer(data: BudgetData, lineId: string, m: Month): ExplainPool[] {
  const line = data.transferLines.find((l) => l.id === lineId)
  const out: ExplainPool[] = []
  for (const pool of data.pools) {
    const anchor = activeAnchor(pool, m)
    if (!anchor) continue
    let cur = anchorAmountsOre(anchor)
    const base = cur[lineId]
    let prevBudget = poolBudget(data, pool.id, anchor.from)
    const steps: ExplainStep[] = []
    for (let mm = addMonths(anchor.from, 1); mm <= m; mm = addMonths(mm, 1)) {
      const b = poolBudget(data, pool.id, mm)
      const next = applyRuleDelta(data, pool, anchor, cur, b - prevBudget)
      const d = (next[lineId] ?? 0) - (cur[lineId] ?? 0)
      if (b !== prevBudget) {
        const posts = data.posts
          .filter((p) => p.poolId === pool.id)
          .map((p) => ({ name: p.name, old: postMonthly(p, addMonths(mm, -1)), new: postMonthly(p, mm) }))
          .filter((x) => x.old !== x.new)
        if (d !== 0 || (base !== undefined && posts.length)) steps.push({ month: mm, delta: d, posts, share: line ? anchor.changeShares[line.personId] ?? 0 : 0 })
      }
      cur = next
      prevBudget = b
    }
    const total = cur[lineId]
    if (total === undefined && base === undefined) continue
    out.push({
      poolId: pool.id, poolName: pool.name, anchorFrom: anchor.from, anchorNote: anchor.note,
      base: base ?? 0, steps: steps.filter((s) => s.delta !== 0), total: total ?? 0, ruleText: anchorRuleText(data, anchor),
    })
  }
  return out.filter((p) => p.total !== 0 || p.base !== 0 || p.steps.length)
}
