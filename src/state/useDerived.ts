import { createContext, useContext } from 'react'
import type { Month } from '../types'

// Memoiserede beregninger til siderne kommer i Fase 3.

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
