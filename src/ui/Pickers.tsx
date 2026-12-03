import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Month } from '../types'
import { addMonths, formatMonth } from '../engine/months'

export function MonthPicker({ value, onChange, min, max }: { value: Month; onChange: (m: Month) => void; min?: Month; max?: Month }) {
  const prev = addMonths(value, -1)
  const next = addMonths(value, 1)
  return (
    <div className="picker" role="group" aria-label="Vælg måned">
      <button type="button" onClick={() => onChange(prev)} disabled={!!min && prev < min} aria-label="Forrige måned">
        <ChevronLeft size={18} />
      </button>
      <span className="label" aria-live="polite">{formatMonth(value)}</span>
      <button type="button" onClick={() => onChange(next)} disabled={!!max && next > max} aria-label="Næste måned">
        <ChevronRight size={18} />
      </button>
    </div>
  )
}

export function YearPicker({ value, onChange }: { value: number; onChange: (y: number) => void }) {
  return (
    <div className="picker" role="group" aria-label="Vælg år">
      <button type="button" onClick={() => onChange(value - 1)} aria-label="Forrige år">
        <ChevronLeft size={18} />
      </button>
      <span className="label" style={{ minWidth: 64 }} aria-live="polite">{value}</span>
      <button type="button" onClick={() => onChange(value + 1)} aria-label="Næste år">
        <ChevronRight size={18} />
      </button>
    </div>
  )
}
