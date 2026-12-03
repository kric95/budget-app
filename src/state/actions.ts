// Rene handlinger: (data, args) => nyData. Flere kommer i Fase 4–5 (PLAN.md 8.2).
import type { Allocation, BudgetData, Month, PersonId, Rule } from '../types'
import { applyImport, type ImportPlan } from '../engine/matching'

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
export function allocateTransaction(data: BudgetData, txId: string, allocations: Allocation[], rememberRule?: Rule): BudgetData {
  const settle = new Set(allocations.flatMap((a) => (a.kind === 'correction' ? [a.correctionId] : [])))
  return {
    ...data,
    transactions: data.transactions.map((t) => (t.id === txId ? { ...t, allocations, status: 'confirmed' } : t)),
    corrections: settle.size ? data.corrections.map((c) => (settle.has(c.id) ? { ...c, settled: true } : c)) : data.corrections,
    rules: rememberRule ? [...data.rules, rememberRule] : data.rules,
  }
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
