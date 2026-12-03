// Rene handlinger: (data, args) => nyData. Flere kommer i Fase 4–5 (PLAN.md 8.2).
import type { BudgetData, PersonId } from '../types'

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
