import { createContext, useContext, useMemo } from 'react'
import type { BudgetData, Month } from '../types'
import { getToday } from '../engine/today'
import { latestCsvDate, latestActualBalance, modelledMonthEnd } from '../engine/balance'
import { useData } from './DataContext'
import { computeFlags } from '../engine/flags'

/** Den valgte måned i topbaren. */
export interface MonthState {
  month: Month
  setMonth: (m: Month) => void
}

export const MonthContext = createContext<MonthState | null>(null)

export function useSelectedMonth(): MonthState {
  const v = useContext(MonthContext)
  if (!v) throw new Error('useSelectedMonth skal bruges inde i MonthContext')
  return v
}

/** Dags dato (kan overstyres i udvikling med localStorage['bk.debugToday']). */
export function useToday() {
  return useMemo(() => getToday(), [])
}

/** Opslag der bruges på flere sider. Memoiseres pr. dataversion. */
export function useBasics() {
  const { data } = useData()
  return useMemo(() => basics(data), [data])
}

function basics(data: BudgetData) {
  const personName = (id: string) => data.settings.persons.find((p) => p.id === id)?.name ?? id
  return {
    personName,
    lastCsv: latestCsvDate(data),
    latestBalance: latestActualBalance(data),
    modelled: modelledMonthEnd(data),
    categoryById: new Map(data.categories.map((c) => [c.id, c])),
    poolById: new Map(data.pools.map((p) => [p.id, p])),
    lineById: new Map(data.transferLines.map((l) => [l.id, l])),
    sortedLines: [...data.transferLines].sort((a, b) => a.order - b.order),
    sortedCategories: [...data.categories].sort((a, b) => a.order - b.order),
  }
}

/** Handlingslisten for den aktuelle bruger. */
export function useFlags() {
  const { data, connection } = useData()
  const today = useToday()
  return useMemo(
    () => computeFlags(data, today, { role: connection.role, personId: connection.personId }),
    [data, today, connection.role, connection.personId],
  )
}
