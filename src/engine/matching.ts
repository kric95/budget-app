import type { Allocation, BudgetData, ISODate, ImportLogEntry, Month, Rule, RuleTarget, Transaction } from '../types'
import type { ParsedRow } from './csv'
import { fromOre, toOre } from './money'
import { addMonths, monthOf } from './months'
import { expectedCharge } from './budget'
import { bankAmount } from './transfers'
import { fnv1a, newId } from './ids'

/** Normalisering til regelmatch. */
export function norm(s: string): string {
  return s.normalize('NFC').toUpperCase().replace(/\s+/g, ' ').trim()
}

export interface TxLike {
  date: ISODate
  amount: number
  text: string
}

/** Måned en overførsel tæller for: på/efter skæringsdagen → næste måned. */
export function transferMonth(data: BudgetData, date: ISODate): Month {
  const m = monthOf(date)
  return Number(date.slice(8, 10)) >= data.settings.transferCutoffDay ? addMonths(m, 1) : m
}

function textMatches(rule: Rule, tx: TxLike): boolean {
  const t = norm(tx.text)
  return rule.match.textContains.some((tok) => tok.trim() !== '' && t.includes(norm(tok)))
}

function directionOf(amount: number): 'in' | 'out' {
  return amount < 0 ? 'out' : 'in'
}

function amountMatches(rule: Rule, amount: number): boolean {
  const a = Math.abs(amount)
  return (rule.match.amountMin === undefined || a >= rule.match.amountMin) && (rule.match.amountMax === undefined || a <= rule.match.amountMax)
}

/** Regler hvor retning, tekst og beløb passer. */
export function candidateRules(data: BudgetData, tx: TxLike): Rule[] {
  const dir = directionOf(tx.amount)
  return data.rules.filter((r) => r.match.direction === dir && textMatches(r, tx) && amountMatches(r, tx.amount))
}

/** Mål → allocations. null hvis målet ikke kan anvendes (fx split med forkert fortegn). */
export function applyTarget(data: BudgetData, target: RuleTarget, tx: TxLike): Allocation[] | null {
  const m = monthOf(tx.date)
  switch (target.kind) {
    case 'post':
      return [{ kind: 'post', postId: target.postId, amount: tx.amount, month: m }]
    case 'transferLine':
      return [{ kind: 'transferLine', lineId: target.lineId, amount: tx.amount, month: transferMonth(data, tx.date) }]
    case 'ignore':
      return [{ kind: 'ignore', amount: tx.amount, month: m }]
    case 'split': {
      const sign = tx.amount < 0 ? -1 : 1
      const parts = target.parts.map((p) => ({ postId: p.postId, ore: sign * toOre(Math.abs(p.amount)) }))
      const rest = toOre(tx.amount) - parts.reduce((s, p) => s + p.ore, 0)
      if (rest * sign < 0) return null
      const allocs: Allocation[] = parts.map((p) => ({ kind: 'post', postId: p.postId, amount: fromOre(p.ore), month: m }))
      if (rest !== 0) allocs.push({ kind: 'post', postId: target.remainderPostId, amount: fromOre(rest), month: m })
      return allocs
    }
  }
}

export interface Categorization {
  allocations: Allocation[]
  status: Transaction['status']
  ruleId?: string
}

/** Kører reglerne på én postering – PLAN.md 6.3. */
export function categorize(data: BudgetData, tx: TxLike): Categorization {
  // Regler med samme mål tæller som én kandidat
  const seenTargets = new Set<string>()
  const cands = candidateRules(data, tx).filter((r) => {
    const k = targetKey(r.target)
    if (seenTargets.has(k)) return false
    seenTargets.add(k)
    return true
  })
  let chosen: Rule | undefined
  if (cands.length === 1) chosen = cands[0]
  else if (cands.length > 1 && cands.every((r) => r.target.kind === 'post')) {
    const m = monthOf(tx.date)
    const a = toOre(Math.abs(tx.amount))
    const scored = cands
      .map((r) => {
        const post = data.posts.find((p) => p.id === (r.target as { postId: string }).postId)
        const exp = post ? expectedCharge(post, m) : 0
        return { r, exp, dist: Math.abs(a - exp) }
      })
      .sort((x, y) => x.dist - y.dist)
    const [best, second] = scored
    if (best.exp > 0 && best.dist <= 0.15 * best.exp && best.dist * 2 <= second.dist) chosen = best.r
  }
  if (!chosen) return { allocations: [], status: 'needs-review' }
  const allocs = applyTarget(data, chosen.target, tx)
  if (!allocs) return { allocations: [], status: 'needs-review' }
  // Reglen udfylder forslaget, men posteringen skal godkendes (fx en del der varierer hver måned)
  if (chosen.confirm) return { allocations: allocs, status: 'needs-review', ruleId: chosen.id }
  return { allocations: allocs, status: 'auto', ruleId: chosen.id }
}

/** Id for en CSV-række: 'nd-' + FNV-1a af dato|øre|tekst|saldo-øre. */
export function csvTxId(row: ParsedRow): string {
  const bal = row.balance === null ? '' : String(toOre(row.balance))
  return 'nd-' + fnv1a(`${row.date}|${toOre(row.amount)}|${row.text}|${bal}`)
}

export interface ImportSummary {
  rows: number
  new: number
  duplicates: number
  skipped: number
  autoCategorized: number
  needsReview: number
  firstDate: ISODate | null
  lastDate: ISODate | null
}

export interface ImportPlan {
  transactions: Transaction[]
  summary: ImportSummary
  importId: string
}

/** Planlægger en import (ændrer ikke data) – PLAN.md 6.2. */
export function planImport(data: BudgetData, rows: ParsedRow[], importId = newId('imp')): ImportPlan {
  const existing = new Set(data.transactions.map((t) => t.id))
  const seen = new Set<string>()
  const txs: Transaction[] = []
  let duplicates = 0
  let skipped = 0
  rows.forEach((row, i) => {
    if (row.date < data.settings.importStartDate) {
      skipped++
      return
    }
    const id = csvTxId(row)
    if (existing.has(id) || seen.has(id)) {
      duplicates++
      return
    }
    seen.add(id)
    const c = categorize(data, row)
    txs.push({
      id,
      date: row.date,
      amount: row.amount,
      text: row.text,
      balance: row.balance,
      source: 'nordea-csv',
      seq: rows.length - i,
      importId,
      allocations: c.allocations,
      status: c.status,
    })
  })
  const dates = txs.map((t) => t.date).sort()
  return {
    importId,
    transactions: txs,
    summary: {
      rows: rows.length,
      new: txs.length,
      duplicates,
      skipped,
      autoCategorized: txs.filter((t) => t.status === 'auto').length,
      needsReview: txs.filter((t) => t.status === 'needs-review').length,
      firstDate: dates[0] ?? null,
      lastDate: dates.at(-1) ?? null,
    },
  }
}

/** Anvender en planlagt import: tilføjer posteringer og en log-linje. */
export function applyImport(data: BudgetData, plan: ImportPlan, fileName: string, importedAt: string): BudgetData {
  const entry: ImportLogEntry = { id: plan.importId, importedAt, fileName, ...plan.summary }
  return { ...data, transactions: [...data.transactions, ...plan.transactions], importLog: [...data.importLog, entry] }
}

// ---------- Forslag i indbakken ----------

export type Suggestion =
  | { kind: 'post'; postId: string; month: Month; expected: number }
  | { kind: 'transferLine'; lineId: string; month: Month; expected: number }
  | { kind: 'correction'; correctionId: string; month: Month; expected: number }
  | { kind: 'split'; rule: Rule }

/** Op til 3 forslag – PLAN.md 6.3 "Forslag i indbakken". `expected` i øre. */
export function suggestions(data: BudgetData, tx: TxLike): Suggestion[] {
  const out: Suggestion[] = []
  const key = (s: Suggestion) => (s.kind === 'post' ? `p:${s.postId}` : s.kind === 'transferLine' ? `l:${s.lineId}` : s.kind === 'correction' ? `c:${s.correctionId}` : `s:${s.rule.id}`)
  const push = (s: Suggestion) => { if (!out.some((o) => key(o) === key(s))) out.push(s) }
  const dir = directionOf(tx.amount)
  const a = toOre(Math.abs(tx.amount))
  const m = monthOf(tx.date)
  const tm = transferMonth(data, tx.date)

  // 1. Regler hvor teksten passer, men beløbet ikke gør
  for (const r of data.rules) {
    if (r.match.direction !== dir || !textMatches(r, tx)) continue
    const t = r.target
    if (t.kind === 'post') {
      const post = data.posts.find((p) => p.id === t.postId)
      if (post) push({ kind: 'post', postId: t.postId, month: m, expected: expectedCharge(post, m) })
    } else if (t.kind === 'transferLine') {
      const line = data.transferLines.find((l) => l.id === t.lineId)
      if (line) push({ kind: 'transferLine', lineId: t.lineId, month: tm, expected: bankAmount(line, tm) })
    } else if (t.kind === 'split') push({ kind: 'split', rule: r })
  }
  if (dir === 'out') {
    // Åbne udbetalinger med (næsten) samme beløb
    for (const c of data.corrections)
      if (!c.settled && c.amount < 0 && Math.abs(toOre(-c.amount) - a) <= 100)
        push({ kind: 'correction', correctionId: c.id, month: c.month, expected: toOre(-c.amount) })
    // 2. Aktive poster med forventet træk inden for 5 %
    data.posts
      .filter((p) => !p.archived)
      .map((p) => ({ p, exp: expectedCharge(p, m) }))
      .filter((x) => x.exp > 0 && Math.abs(x.exp - a) <= 0.05 * a)
      .sort((x, y) => Math.abs(x.exp - a) - Math.abs(y.exp - a))
      .forEach((x) => push({ kind: 'post', postId: x.p.id, month: m, expected: x.exp }))
  } else {
    // 3. Overførselslinjer inden for 1 kr. + åbne engangsudligninger
    for (const l of data.transferLines) {
      const b = bankAmount(l, tm)
      if (b > 0 && Math.abs(b - a) <= 100) push({ kind: 'transferLine', lineId: l.id, month: tm, expected: b })
    }
    for (const c of data.corrections)
      if (!c.settled && c.amount > 0) push({ kind: 'correction', correctionId: c.id, month: c.month, expected: toOre(c.amount) })
  }
  return out.slice(0, 3)
}

// ---------- Lær regler (6.4) ----------

/** Foreslået token: norm(tekst) uden afsluttende ciffergrupper (≥ 5 cifre) og tegnsætning. */
export function suggestToken(text: string): string {
  let t = norm(text)
  for (;;) {
    const next = t.replace(/[\s.,;:!?·\-–]+$/u, '').replace(/\s*\d{5,}$/u, '').trim()
    if (next === t) return t
    t = next
  }
}

export function targetKey(t: RuleTarget): string {
  switch (t.kind) {
    case 'post': return `post:${t.postId}`
    case 'transferLine': return `line:${t.lineId}`
    case 'split': return `split:${t.parts.map((p) => p.postId).join(',')}>${t.remainderPostId}`
    case 'ignore': return 'ignore'
  }
}

export interface RuleProposal {
  rule: Rule
  /** Hvis samme tekst bruges af en anden regel: den regel (vises som forklaring). */
  conflictsWith?: Rule
}

/** Foreslår en lært regel ud fra en kategoriseret postering. */
export function proposeRule(data: BudgetData, tx: TxLike, target: RuleTarget, today: ISODate, token = suggestToken(tx.text)): RuleProposal {
  const direction = directionOf(tx.amount)
  const conflict = data.rules.find(
    (r) =>
      r.match.direction === direction &&
      r.match.textContains.some((t) => norm(t).includes(norm(token)) || norm(token).includes(norm(t))) &&
      targetKey(r.target) !== targetKey(target),
  )
  const a = Math.abs(tx.amount)
  const match: Rule['match'] = { textContains: [token], direction }
  if (conflict) {
    match.amountMin = Math.round(a * 0.75)
    match.amountMax = Math.round(a * 1.25)
  }
  return { rule: { id: newId('r'), match, target, source: 'learned', createdAt: today }, conflictsWith: conflict }
}

function rangesOverlap(a: Rule['match'], b: Rule['match']): boolean {
  const aMin = a.amountMin ?? 0, aMax = a.amountMax ?? Infinity
  const bMin = b.amountMin ?? 0, bMax = b.amountMax ?? Infinity
  return aMin <= bMax && bMin <= aMax
}

/**
 * Lærte regler, som en ny lært regel erstatter: samme retning, samme tekst og overlappende beløb.
 * Regler fra start og manuelle regler røres ikke.
 */
export function supersededRules(data: BudgetData, rule: Rule): Rule[] {
  const toks = new Set(rule.match.textContains.map(norm))
  return data.rules.filter(
    (r) =>
      r.id !== rule.id &&
      r.source === 'learned' &&
      r.match.direction === rule.match.direction &&
      r.match.textContains.some((t) => toks.has(norm(t))) &&
      rangesOverlap(r.match, rule.match),
  )
}

/** Regel med påmindelse/godkendelse, der passer på posteringen (til indbakken). */
export function confirmRuleFor(data: BudgetData, tx: TxLike): Rule | undefined {
  return candidateRules(data, tx).find((r) => r.confirm)
}
