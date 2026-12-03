import { describe, expect, it } from 'vitest'
import {
  addDays, addMonths, daysInMonth, formatDate, formatMonth, formatMonthShort, monthDiff,
  monthOf, monthRange, yearMonths,
} from '../months'

describe('months', () => {
  it('addMonths over årsskifte', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-05', -17)).toBe('2024-12')
    expect(addMonths('2026-05', 0)).toBe('2026-05')
  })
  it('monthRange er inklusiv', () => {
    expect(monthRange('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
    expect(monthRange('2026-03', '2026-02')).toEqual([])
  })
  it('monthDiff, monthOf, daysInMonth', () => {
    expect(monthDiff('2026-11', '2027-01')).toBe(2)
    expect(monthOf('2026-12-03')).toBe('2026-12')
    expect(daysInMonth('2028-02')).toBe(29)
    expect(daysInMonth('2026-02')).toBe(28)
    expect(daysInMonth('2026-11')).toBe(30)
  })
  it('formatering på dansk', () => {
    expect(formatMonth('2026-12')).toBe('december 2026')
    expect(formatMonthShort('2026-12')).toBe('dec. 2026')
    expect(formatMonthShort('2026-05')).toBe('maj 2026')
    expect(formatDate('2026-12-03')).toBe('3. dec.')
  })
  it('yearMonths og addDays', () => {
    expect(yearMonths(2026)).toHaveLength(12)
    expect(yearMonths(2026)[11]).toBe('2026-12')
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})
