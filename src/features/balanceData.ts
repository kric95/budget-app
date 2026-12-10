import type { BudgetData, ISODate } from '../types'
import { actualBalanceSeries, forecast, modelledMonthEnd, type Forecast } from '../engine/balance'
import { daysInMonth, makeDate } from '../engine/months'
import { fromOre } from '../engine/money'

export interface ChartRow {
  t: number
  date: ISODate
  actual?: number
  modelled?: number
  forecast?: number
  /** Hvad der skete på datoen (til tooltip). */
  labels?: string[]
}

export const dayMs = (d: ISODate) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))

/** Data til saldografen: faktisk (CSV), beregnet månedsslut (før CSV) og prognose. Beløb i kroner. */
export function balanceChartData(data: BudgetData, today: ISODate, horizonDays = 120, fromDate?: ISODate) {
  const rows = new Map<number, ChartRow>()
  const row = (date: ISODate) => {
    const t = dayMs(date)
    if (!rows.has(t)) rows.set(t, { t, date })
    return rows.get(t)!
  }
  for (const [m, v] of Object.entries(modelledMonthEnd(data))) {
    const date = makeDate(m, daysInMonth(m))
    if (!fromDate || date >= fromDate) row(date).modelled = fromOre(v)
  }
  for (const p of actualBalanceSeries(data)) if (!fromDate || p.date >= fromDate) row(p.date).actual = fromOre(p.balance) // sidste pr. dag vinder
  const fc: Forecast | null = forecast(data, today, horizonDays)
  if (fc) {
    row(fc.start.date).forecast = fromOre(fc.start.balance)
    for (const p of fc.points) {
      const r = row(p.date)
      r.forecast = fromOre(p.balance)
      r.labels = [...(r.labels ?? []), `${p.label} ${p.amount > 0 ? '+' : '−'}${Math.abs(fromOre(p.amount)).toLocaleString('da-DK', { maximumFractionDigits: 2 })}`]
    }
  }
  return { rows: [...rows.values()].sort((a, b) => a.t - b.t), fc }
}
