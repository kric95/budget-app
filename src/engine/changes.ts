import type { BudgetData, Month, PersonId, Pool, PoolAnchor } from '../types'
import { fromOre, toOre, type Ore } from './money'
import { poolBudget, postMonthly } from './budget'
import { activeAnchor, applyRuleDelta, poolAmounts, expectedTransfer, findPool } from './pools'
import { bankAmount } from './transfers'

export type ChangeSplit = { mode: 'rule' } | { mode: 'custom'; personDeltas: Record<PersonId, Ore> }

export interface ChangeLine {
  lineId: string
  personId: PersonId
  before: Ore
  after: Ore
  bankNow: Ore
}

export interface ChangePreview {
  newData: BudgetData
  lines: ChangeLine[]
  /** Ændring i postens månedsbeløb (øre). */
  delta: Ore
  /** Ændring pr. overførselslinje i puljen i måned `from` (øre). */
  lineDeltas: Record<string, Ore>
  /** Findes der en senere beløbsversion, som bevares? */
  laterVersionFrom?: Month
}

export class ChangeError extends Error {}

function addTo(target: Record<string, number>, lineDeltas: Record<string, Ore>) {
  for (const [lineId, d] of Object.entries(lineDeltas)) {
    if (d === 0) continue
    target[lineId] = fromOre(toOre(target[lineId] ?? 0) + d)
  }
}

function diffAmounts(before: Record<string, Ore>, after: Record<string, Ore>): Record<string, Ore> {
  const out: Record<string, Ore> = {}
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const d = (after[k] ?? 0) - (before[k] ?? 0)
    if (d !== 0) out[k] = d
  }
  return out
}

function personDeltasToLines(pool: Pool, personDeltas: Record<PersonId, Ore>): Record<string, Ore> {
  const out: Record<string, Ore> = {}
  for (const [pid, d] of Object.entries(personDeltas)) {
    const line = pool.defaultLines[pid]
    if (!line) throw new ChangeError(`Fordelingen har ingen overførsel for ${pid}`)
    out[line] = (out[line] ?? 0) + d
  }
  return out
}

/**
 * Ændringsguiden: forhåndsvis en ændring af en udgifts månedsbeløb – PLAN.md 8.1.
 * `newMonthly` og custom-deltaer er i øre. Ændrer ikke `data`.
 */
export function previewPostChange(
  data: BudgetData,
  postId: string,
  newMonthly: Ore,
  from: Month,
  split: ChangeSplit,
): ChangePreview {
  const post = data.posts.find((p) => p.id === postId)
  if (!post) throw new ChangeError(`Ukendt udgift: ${postId}`)
  const pool = findPool(data, post.poolId)
  if (!pool) throw new ChangeError(`Ukendt fordeling: ${post.poolId}`)

  const delta = newMonthly - postMonthly(post, from)
  const laterVersionFrom = post.amounts.filter((v) => v.from > from).map((v) => v.from).sort()[0]

  // 1) Ny data med opdateret beløbstidslinje
  const newData: BudgetData = structuredClone(data)
  const newPost = newData.posts.find((p) => p.id === postId)!
  newPost.amounts = [...newPost.amounts.filter((v) => v.from !== from), { from, monthly: fromOre(newMonthly) }]
    .sort((a, b) => (a.from < b.from ? -1 : 1))
  // Bevar en evt. note på en erstattet version
  const replaced = post.amounts.find((v) => v.from === from)
  if (replaced?.note) newPost.amounts.find((v) => v.from === from)!.note = replaced.note

  const newPool = newData.pools.find((p) => p.id === pool.id)!
  const anchor = activeAnchor(pool, from)
  const beforeAmounts = poolAmounts(data, pool.id, from)

  // 2) Persondeltaer → linjedeltaer i måned `from`
  let lineDeltas: Record<string, Ore>
  if (split.mode === 'custom') {
    const sum = Object.values(split.personDeltas).reduce((s, d) => s + d, 0)
    if (sum !== delta) throw new ChangeError(`Fordelingen skal summe til ændringen (mangler ${fromOre(delta - sum)} kr.)`)
    lineDeltas = personDeltasToLines(pool, split.personDeltas)
  } else if (!anchor) {
    throw new ChangeError(`${pool.name} har ingen aftale i ${from}`)
  } else if (anchor.from === from) {
    lineDeltas = diffAmounts(beforeAmounts, applyRuleDelta(data, pool, anchor, beforeAmounts, delta))
  } else {
    // Ingen aftale netop i `from`: den iterative beregning tager ændringen med af sig selv.
    lineDeltas = diffAmounts(beforeAmounts, poolAmounts(newData, pool.id, from))
  }

  // 3) Aftaler
  const anchorAtFrom = newPool.anchors.find((a) => a.from === from)
  if (anchorAtFrom) {
    addTo(anchorAtFrom.amounts, lineDeltas)
  } else if (split.mode === 'custom') {
    if (!anchor) throw new ChangeError(`${pool.name} har ingen aftale i ${from}`)
    const amounts: Record<string, number> = {}
    for (const [k, v] of Object.entries(beforeAmounts)) amounts[k] = fromOre(v)
    addTo(amounts, lineDeltas)
    const created: PoolAnchor = {
      from,
      amounts,
      changeShares: { ...anchor.changeShares },
      roundPersonId: anchor.roundPersonId,
    }
    newPool.anchors = [...newPool.anchors, created].sort((a, b) => (a.from < b.from ? -1 : 1))
  }

  // Senere aftaler: læg ændringen til, så kontrollen (sum = budget) holder.
  for (const a of newPool.anchors) {
    if (a.from <= from) continue
    const budgetDelta = poolBudget(newData, pool.id, a.from) - poolBudget(data, pool.id, a.from)
    if (budgetDelta === 0) continue
    if (budgetDelta === delta) {
      addTo(a.amounts, lineDeltas)
    } else {
      // En senere beløbsversion ændrer billedet: fordel efter den senere aftales egen regel.
      const before: Record<string, Ore> = {}
      for (const [k, v] of Object.entries(a.amounts)) before[k] = toOre(v)
      addTo(a.amounts, diffAmounts(before, applyRuleDelta(newData, newPool, a, before, budgetDelta)))
    }
  }

  // 4) Resultat pr. overførselslinje
  const lines: ChangeLine[] = [...data.transferLines]
    .sort((a, b) => a.order - b.order)
    .map((l) => ({
      lineId: l.id,
      personId: l.personId,
      before: expectedTransfer(data, l.id, from),
      after: expectedTransfer(newData, l.id, from),
      bankNow: bankAmount(l, from),
    }))

  return { newData, lines, delta, lineDeltas, laterVersionFrom }
}

export function applyPostChange(
  data: BudgetData,
  postId: string,
  newMonthly: Ore,
  from: Month,
  split: ChangeSplit,
): BudgetData {
  return previewPostChange(data, postId, newMonthly, from, split).newData
}
