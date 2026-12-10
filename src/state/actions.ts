// Rene handlinger: (data, args) => nyData. Flere kommer i Fase 4–5 (PLAN.md 8.2).
import type { Allocation, BudgetData, Correction, Month, PersonId, PoolAnchor, Post, Rule } from '../types'
import { formatOre, toOre } from '../engine/money'
import { poolBudget, postMonthly } from '../engine/budget'
import { previewPostChange } from '../engine/changes'
import { addMonths, formatMonthShort } from '../engine/months'
import { applyImport, supersededRules, type ImportPlan } from '../engine/matching'

export interface Action {
  /** Kort dansk commit-besked. */
  message: string
  apply: (data: BudgetData) => BudgetData
}

export function renamePerson(data: BudgetData, personId: PersonId, name: string): BudgetData {
  return {
    ...data,
    settings: {
      ...data.settings,
      persons: data.settings.persons.map((p) => (p.id === personId ? { ...p, name } : p)),
    },
  }
}

export function renamePersonAction(personId: PersonId, oldName: string, name: string): Action {
  return {
    message: `Indstillinger: ${oldName} → ${name}`,
    apply: (d) => renamePerson(d, personId, name),
  }
}

export function setHouseholdName(data: BudgetData, name: string): BudgetData {
  return { ...data, settings: { ...data.settings, householdName: name } }
}

// ---------- Fase 4: import, kategorisering og regler ----------

export function importTransactions(data: BudgetData, plan: ImportPlan, fileName: string, importedAt: string): BudgetData {
  return applyImport(data, plan, fileName, importedAt)
}

/** Sætter kategorien på en postering (status 'confirmed'). Allocation på udligning → udligningen er afregnet. */
export function allocateTransaction(data: BudgetData, txId: string, allocations: Allocation[], rememberRule?: Rule, note?: string): BudgetData {
  const settle = new Set(allocations.flatMap((a) => (a.kind === 'correction' ? [a.correctionId] : [])))
  return {
    ...data,
    transactions: data.transactions.map((t) =>
      t.id === txId ? withNote({ ...t, allocations, status: 'confirmed' as const }, note ?? t.note) : t,
    ),
    corrections: settle.size ? data.corrections.map((c) => (settle.has(c.id) ? { ...c, settled: true } : c)) : data.corrections,
    rules: rememberRule ? withLearnedRule(data, rememberRule) : data.rules,
  }
}

/** Tilføj en lært regel; den erstatter tidligere lærte regler med samme tekst og overlappende beløb. */
export function withLearnedRule(data: BudgetData, rule: Rule): Rule[] {
  const old = new Set(supersededRules(data, rule).map((r) => r.id))
  return [...data.rules.filter((r) => !old.has(r.id)), rule]
}

function withNote<T extends { note?: string }>(t: T, note: string | undefined): T {
  const n = note?.trim()
  const { note: _old, ...rest } = t
  return (n ? { ...rest, note: n } : rest) as T
}

/** Sæt eller fjern noten på en postering. */
export function setTransactionNote(data: BudgetData, txId: string, note: string): BudgetData {
  return { ...data, transactions: data.transactions.map((t) => (t.id === txId ? withNote(t, note) : t)) }
}

export function clearAllocation(data: BudgetData, txId: string): BudgetData {
  return {
    ...data,
    transactions: data.transactions.map((t) => (t.id === txId ? { ...t, allocations: [], status: 'needs-review' } : t)),
  }
}

export function setAllocationMonth(data: BudgetData, txId: string, index: number, month: Month): BudgetData {
  return {
    ...data,
    transactions: data.transactions.map((t) =>
      t.id === txId ? { ...t, allocations: t.allocations.map((a, i) => (i === index ? { ...a, month } : a)) } : t,
    ),
  }
}

export function addRule(data: BudgetData, rule: Rule): BudgetData {
  return { ...data, rules: [...data.rules, rule] }
}

export function updateRule(data: BudgetData, rule: Rule): BudgetData {
  return { ...data, rules: data.rules.map((r) => (r.id === rule.id ? rule : r)) }
}

export function deleteRule(data: BudgetData, ruleId: string): BudgetData {
  return { ...data, rules: data.rules.filter((r) => r.id !== ruleId) }
}

// ---------- Fase 5: ændringer (PLAN.md 8.2) ----------

function sortByFrom<T extends { from: string }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
}

/** Indsæt eller erstat en "sat op i banken"-version. `amount` i kroner. */
export function addBankVersion(data: BudgetData, lineId: string, from: Month, amount: number, note?: string): BudgetData {
  return {
    ...data,
    transferLines: data.transferLines.map((l) =>
      l.id === lineId
        ? { ...l, bankAmounts: sortByFrom([...l.bankAmounts.filter((v) => v.from !== from), { from, amount, ...(note ? { note } : {}) }]) }
        : l,
    ),
  }
}

export class ActionError extends Error {}

/** Opret eller erstat en aftale. Summen skal = puljens budget i `from`. */
export function setAnchor(data: BudgetData, poolId: string, anchor: PoolAnchor): BudgetData {
  const sum = Object.values(anchor.amounts).reduce((s, v) => s + toOre(v), 0)
  const budget = poolBudget(data, poolId, anchor.from)
  if (sum !== budget) throw new ActionError(`Aftalen giver ${formatOre(sum)}, men budgettet er ${formatOre(budget)}`)
  const shares = Object.values(anchor.changeShares).reduce((s, v) => s + v, 0)
  if (Math.abs(shares - 1) > 1e-9) throw new ActionError('Andelene skal give 100 % tilsammen')
  return {
    ...data,
    pools: data.pools.map((p) => (p.id === poolId ? { ...p, anchors: sortByFrom([...p.anchors.filter((a) => a.from !== anchor.from), anchor]) } : p)),
  }
}

export function addPost(data: BudgetData, post: Post): BudgetData {
  return { ...data, posts: [...data.posts, post] }
}

export function updatePost(data: BudgetData, postId: string, patch: Partial<Omit<Post, 'id' | 'amounts'>>): BudgetData {
  return { ...data, posts: data.posts.map((p) => (p.id === postId ? { ...p, ...patch } : p)) }
}

export function archivePost(data: BudgetData, postId: string, archived = true): BudgetData {
  return updatePost(data, postId, { archived })
}

export function addCorrection(data: BudgetData, c: Correction): BudgetData {
  return { ...data, corrections: [...data.corrections, c] }
}

export function settleCorrection(data: BudgetData, correctionId: string, settled = true): BudgetData {
  return { ...data, corrections: data.corrections.map((c) => (c.id === correctionId ? { ...c, settled } : c)) }
}

export function deleteCorrection(data: BudgetData, correctionId: string): BudgetData {
  return { ...data, corrections: data.corrections.filter((c) => c.id !== correctionId) }
}

export function dismissFlag(data: BudgetData, key: string): BudgetData {
  return data.dismissedFlags.includes(key) ? data : { ...data, dismissedFlags: [...data.dismissedFlags, key] }
}

export function undismissAll(data: BudgetData): BudgetData {
  return { ...data, dismissedFlags: [] }
}

/** Flyt alle allocations for en post fra én måned til en anden (fx realkredit nov → dec). */
export function moveAllocations(data: BudgetData, postId: string, from: Month, to: Month): BudgetData {
  return {
    ...data,
    transactions: data.transactions.map((t) =>
      t.allocations.some((a) => a.kind === 'post' && a.postId === postId && a.month === from)
        ? { ...t, allocations: t.allocations.map((a) => (a.kind === 'post' && a.postId === postId && a.month === from ? { ...a, month: to } : a)) }
        : t,
    ),
  }
}

export { applyPostChange } from '../engine/changes'

export function undismissFlag(data: BudgetData, key: string): BudgetData {
  return { ...data, dismissedFlags: data.dismissedFlags.filter((k) => k !== key) }
}

// ---------- Ny betalingsaftale (fx omlagt lån: ny frekvens og nyt beløb fra en bestemt måned) ----------

export interface PaymentAgreementChange {
  postId: string
  /** Sidste måned den gamle aftale gælder (dens budget sættes til 0 fra måneden efter). */
  lastMonth: Month
  /** Første måned for den nye aftale. */
  start: Month
  /** Nyt månedsbeløb (øre, udglattet). */
  newMonthly: number
  schedule: Post['schedule']
  name: string
  note?: string
}

/**
 * Afslutter en udgifts aftale og opretter en ny udgift med ny frekvens og nyt beløb.
 * Fordelinger og senere aftaler holdes i balance via ændringsguidens regler (PLAN.md 8.1, "Følg aftalen").
 */
export function changePaymentAgreement(data: BudgetData, c: PaymentAgreementChange): { data: BudgetData; newPostId: string } {
  const old = data.posts.find((p) => p.id === c.postId)
  if (!old) throw new ActionError('Ukendt udgift')
  const stop = addMonths(c.lastMonth, 1)
  let d = data
  if (postMonthly(old, stop) !== 0 || old.amounts.some((v) => v.from > stop && v.monthly !== 0)) {
    d = previewPostChange(d, old.id, 0, stop, { mode: 'rule' }).newData
    // Senere versioner af den gamle aftale nulstilles også
    d = { ...d, posts: d.posts.map((p) => (p.id === old.id ? { ...p, amounts: p.amounts.map((v) => (v.from > stop ? { ...v, monthly: 0 } : v)) } : p)) }
  }
  const oldNote = `Aftalen sluttede efter ${formatMonthShort(c.lastMonth)} – afløst af "${c.name}"${c.note ? `. ${c.note}` : ''}`
  d = updatePost(d, old.id, { archived: true, note: old.note ? `${old.note} · ${oldNote}` : oldNote })
  let id = old.id + '-ny'
  for (let i = 2; d.posts.some((p) => p.id === id); i++) id = `${old.id}-ny${i}`
  const fresh: Post = {
    id, name: c.name, categoryId: old.categoryId, poolId: old.poolId, schedule: c.schedule,
    amounts: [{ from: c.start, monthly: 0 }], flagMode: old.flagMode,
    ...(old.tolerancePct !== undefined ? { tolerancePct: old.tolerancePct } : {}),
    archived: false, order: old.order, ...(c.note ? { note: c.note } : {}),
  }
  d = addPost(d, fresh)
  d = previewPostChange(d, id, c.newMonthly, c.start, { mode: 'rule' }).newData
  // previewPostChange beholder versionen "0 fra start" som erstattet – fjern evt. dublet
  d = { ...d, posts: d.posts.map((p) => (p.id === id ? { ...p, amounts: p.amounts.filter((v, i, xs) => xs.findIndex((x) => x.from === v.from) === i) } : p)) }
  return { data: d, newPostId: id }
}


/** Opdatér generelle indstillinger (advarselsgrænse, skæringsdag, husstandsnavn). */
export function updateSettings(data: BudgetData, patch: Partial<Pick<BudgetData['settings'], 'minBalanceWarning' | 'transferCutoffDay' | 'householdName'>>): BudgetData {
  return { ...data, settings: { ...data.settings, ...patch } }
}

/** Erstat alle data med en backup (allerede valideret). */
export function restoreBackup(_data: BudgetData, backup: BudgetData): BudgetData {
  return backup
}
