import type { ISODate } from '../types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Lokal dato som "YYYY-MM-DD". */
export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * Dags dato. I udvikling kan den overstyres med localStorage['bk.debugToday'] = "2026-12-03".
 * Tests sender altid `today` ind eksplicit.
 */
export function getToday(): ISODate {
  if (import.meta.env?.DEV && typeof localStorage !== 'undefined') {
    const v = localStorage.getItem('bk.debugToday')
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  }
  return toISODate(new Date())
}
