// Månedens gennemgang – Overblikkets tjekliste. Bygger videre på PLAN.md 7 efter Kristoffers ønsker:
// (1) faste betalinger mod sidste betaling og budget, (2) hurtig "✓ Set", (3) overførsler der ikke passer,
// med forklaring, (4) variable udgifter over budget → engangsbeløb i næste måned.
import type { BudgetData, ISODate, Month, PersonId, Post, TransferLine } from '../types'
import { roundKrOre, toOre, type Ore } from './money'
import { addDays, addMonths, monthOf } from './months'
import { chargeFactor, expectedCharge } from './budget'
import { paid } from './paid'
import { bankAmount, received, sameAmount } from './transfers'
import { activeAnchor, expectedTransfer, findPool, otherPerson } from './pools'
import { csvTransactions, expectedDate, latestCsvDate, lineTiming } from './balance'
import { computeFlags, type Flag } from './flags'
import { runningBalance, type RunningBalance } from './running'

export type FixedStatus = 'new-price' | 'off-budget' | 'changed' | 'unchanged'

export interface FixedPayment {
  key: string
  post: Post
  month: Month
  paid: Ore
  budget: Ore
  previous: { month: Month; amount: Ore } | null
  /** paid − previous (null hvis ingen tidligere betaling). */
  vsPrevious: Ore | null
  /** paid − budget */
  vsBudget: Ore
  status: FixedStatus
  seen: boolean
  /** Forslag til nyt månedsbeløb (øre) hvis budgettet skal følge betalingen. */
  suggestedMonthly: Ore
}

export interface VariableCost {
  key: string
  post: Post
  month: Month
  paid: Ore
  budget: Ore
  over: Ore
  /** Forslag: engangsbeløb pr. person i næste måned (øre). */
  perPerson: Record<PersonId, Ore>
  correctionMonth: Month
  handled: boolean
  /** Udgifter med løbende saldo (fx El til bil): saldoen til og med måneden. */
  running?: RunningBalance
}

export type TransferIssueKind = 'setup' | 'received' | 'shortfall' | 'missing'

export interface TransferIssue {
  key: string
  kind: TransferIssueKind
  line: TransferLine
  month: Month
  expected: Ore
  bank: Ore
  received: Ore | null
  seen: boolean
}

export interface MonthReview {
  month: Month
  import: { lastImportAt: string | null; lastTxDate: ISODate | null; needed: boolean }
  inbox: number
  fixed: FixedPayment[]
  variable: VariableCost[]
  transfers: TransferIssue[]
  /** Øvrige handlingskort (uventet måned, manglende træk, aftale-kontrol, udligninger, over budget). */
  other: Flag[]
  pending: { step1: number; fixed: number; variable: number; transfers: number; other: number; total: number }
}

function overTolerance(post: Post, diff: Ore, budget: Ore, tolKr: number): boolean {
  if (post.flagMode === 'exact') return Math.abs(diff) > toOre(tolKr)
  if (post.flagMode === 'tolerance') return Math.abs(diff) > (budget * (post.tolerancePct ?? 0)) / 100
  return false
}

/** Seneste måned før m med træk på posten. */
export function previousPayment(data: BudgetData, postId: string, m: Month): { month: Month; amount: Ore } | null {
  let best: Month | null = null
  for (const tx of data.transactions)
    for (const a of tx.allocations)
      if (a.kind === 'post' && a.postId === postId && a.month < m && (best === null || a.month > best)) best = a.month
  return best ? { month: best, amount: paid(data, postId, best) } : null
}

/** Fordeling af et beløb mellem personerne efter aftalens regel (som i PLAN.md 5.4). */
export function splitByAgreement(data: BudgetData, post: Post, m: Month, amount: Ore): Record<PersonId, Ore> {
  const pool = findPool(data, post.poolId)
  const anchor = pool ? activeAnchor(pool, m) : undefined
  if (!anchor) return {}
  const r = anchor.roundPersonId
  const o = otherPerson(data, anchor)
  const share = anchor.changeShares[r] ?? 0
  let rPart = share * amount
  rPart = share > 0 && share < 1 ? roundKrOre(rPart) : Math.round(rPart)
  const out: Record<PersonId, Ore> = {}
  if (rPart !== 0) out[r] = rPart
  if (o !== undefined && amount - rPart !== 0) out[o] = amount - rPart
  return out
}

export function reviewMonth(data: BudgetData, m: Month, today: ISODate, viewer: { role: 'admin' | 'viewer'; personId: PersonId }): MonthReview {
  const seen = new Set(data.dismissedFlags)
  const tol = data.settings.exactToleranceKr

  // (1) + (2) Faste betalinger
  const fixed: FixedPayment[] = []
  const variable: VariableCost[] = []
  for (const post of data.posts) {
    const got = paid(data, post.id, m)
    // Løbende saldo (fx El til bil): vis altid fra startmåneden; "mangler" når saldoen er negativ
    const running = runningBalance(data, post, m)
    if (running) {
      const key = `RUNNING:${post.id}:${m}:${running.balance}`
      variable.push({
        key, post, month: m, paid: got, budget: expectedCharge(post, m), over: -running.balance,
        perPerson: {}, correctionMonth: addMonths(m, 1), handled: running.balance >= 0 || seen.has(key), running,
      })
      continue
    }
    const hasAlloc = data.transactions.some((t) => t.allocations.some((a) => a.kind === 'post' && a.postId === post.id && a.month === m))
    if (!hasAlloc) continue
    const budget = expectedCharge(post, m)
    if (budget === 0) continue // uventet måned → "Andet"
    if (post.flagMode === 'none') {
      // (4) Variable udgifter
      const over = got - budget
      const key = `OVERRUN:${post.id}:${m}`
      variable.push({
        key, post, month: m, paid: got, budget, over,
        perPerson: over > 0 ? splitByAgreement(data, post, m, over) : {},
        correctionMonth: addMonths(m, 1),
        handled: seen.has(key),
      })
      continue
    }
    // To træk i måneden og intet i næste: håndteres af kortet "Flyt til …" under Andet
    const count = data.transactions.reduce((n, t) => n + t.allocations.filter((a) => a.kind === 'post' && a.postId === post.id && a.month === m).length, 0)
    const nextM = addMonths(m, 1)
    if (count >= 2 && expectedCharge(post, nextM) > 0 && !data.transactions.some((t) => t.allocations.some((a) => a.kind === 'post' && a.postId === post.id && a.month === nextM))) continue
    const prev = previousPayment(data, post.id, m)
    const vsPrevious = prev ? got - prev.amount : null
    const vsBudget = got - budget
    const offBudget = overTolerance(post, vsBudget, budget, tol)
    const changed = vsPrevious !== null && Math.abs(vsPrevious) > toOre(tol)
    const status: FixedStatus = offBudget ? (changed ? 'new-price' : 'off-budget') : changed ? 'changed' : 'unchanged'
    const key = `SEEN:${post.id}:${m}`
    fixed.push({
      key, post, month: m, paid: got, budget, previous: prev, vsPrevious, vsBudget, status,
      seen: seen.has(key) || seen.has(`AMOUNT_CHANGED:${post.id}:${m}`),
      suggestedMonthly: Math.round(got / chargeFactor(post)),
    })
  }
  const rank: Record<FixedStatus, number> = { 'new-price': 0, 'off-budget': 1, changed: 2, unchanged: 3 }
  fixed.sort((a, b) => Number(a.seen) - Number(b.seen) || rank[a.status] - rank[b.status] || a.post.order - b.post.order)

  // (3) Overførsler
  //  - setup: "skal være" ≠ "sat op" for den første måned (m eller næste), hvis overførsel endnu ikke er modtaget
  //  - received: modtaget ≠ sat op (den faste overførsel er ændret i banken?)
  //  - shortfall: modtaget = sat op, men ≠ skal være → dæk forskellen med engangsbeløb næste måned
  //  - missing: forventet overførsel ikke set, selvom importen dækker den forventede dato
  const transfers: TransferIssue[] = []
  const lastTx = latestCsvDate(data)
  const firstCsv = csvTransactions(data)[0]?.date ?? null
  for (const line of [...data.transferLines].sort((a, b) => a.order - b.order)) {
    for (const mm of [m, addMonths(m, 1)]) {
      if (received(data, line.id, mm) !== null) continue
      const exp = expectedTransfer(data, line.id, mm)
      const bank = bankAmount(line, mm)
      if (!sameAmount(data, exp, bank)) {
        const key = `SETUP:${line.id}:${mm}:${exp}`
        transfers.push({ key, kind: 'setup', line, month: mm, expected: exp, bank, received: null, seen: seen.has(key) })
      }
      break
    }
    const rec = received(data, line.id, m)
    const bank = bankAmount(line, m)
    const exp = expectedTransfer(data, line.id, m)
    if (rec !== null && !sameAmount(data, rec, bank)) {
      const key = `RECEIVED:${line.id}:${m}`
      transfers.push({ key, kind: 'received', line, month: m, expected: exp, bank, received: rec, seen: seen.has(key) || seen.has(`TRANSFER_RECEIVED_DIFFERS:${line.id}:${m}`) })
    } else if (rec !== null && !sameAmount(data, rec, exp)) {
      const key = `SHORTFALL:${line.id}:${m}`
      transfers.push({ key, kind: 'shortfall', line, month: m, expected: exp, bank, received: rec, seen: seen.has(key) })
    }
    const cur = monthOf(today)
    const due = m < cur || (m === cur && Number(today.slice(8, 10)) >= 5)
    if (rec === null && bank > 0 && due && firstCsv && lastTx) {
      const when = expectedDate(m, lineTiming(data, line.id) ?? { day: 1, monthOffset: 0 })
      if (when >= firstCsv && addDays(when, 3) <= lastTx) {
        const key = `MISSING:${line.id}:${m}`
        transfers.push({ key, kind: 'missing', line, month: m, expected: exp, bank, received: null, seen: seen.has(key) || seen.has(`TRANSFER_MISSING:${line.id}:${m}`) })
      }
    }
  }

  // Øvrige: genbrug handlingskortene for de typer, der ikke dækkes ovenfor
  const otherTypes: Flag['type'][] = ['LOW_BALANCE', 'EARLY_CHARGE', 'UNEXPECTED_CHARGE', 'MISSING_CHARGE', 'POOL_CONTROL', 'CORRECTION_DUE', 'OVER_BUDGET']
  const variableIds = new Set(data.posts.filter((p) => p.flagMode === 'none').map((p) => p.id))
  const other = computeFlags(data, today, viewer).filter(
    (f) => otherTypes.includes(f.type) && !(f.type === 'OVER_BUDGET' && variableIds.has(f.key.split(':')[1])),
  )

  const lastImport = data.importLog.at(-1)
  const importNeeded = !lastImport || addDays(lastImport.importedAt.slice(0, 10), 14) < today
  const inbox = data.transactions.filter((t) => t.status === 'needs-review').length

  const pFixed = fixed.filter((f) => !f.seen && f.status !== 'unchanged').length
  const pVar = variable.filter((v) => v.over > 0 && !v.handled).length
  const pTr = transfers.filter((t) => !t.seen).length
  const pOther = other.filter((f) => f.severity !== 'info').length
  const step1 = (importNeeded ? 1 : 0) + (inbox > 0 ? 1 : 0)
  return {
    month: m,
    import: { lastImportAt: lastImport?.importedAt ?? null, lastTxDate: lastTx, needed: importNeeded },
    inbox, fixed, variable, transfers, other,
    pending: { step1, fixed: pFixed, variable: pVar, transfers: pTr, other: pOther, total: step1 + pFixed + pVar + pTr + pOther },
  }
}
