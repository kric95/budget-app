import type { ISODate, Month } from '../types'

const NAMES = [
  'januar', 'februar', 'marts', 'april', 'maj', 'juni',
  'juli', 'august', 'september', 'oktober', 'november', 'december',
]
const SHORT = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']

const pad = (n: number) => String(n).padStart(2, '0')

export function parseMonth(m: Month): { year: number; month: number } {
  return { year: Number(m.slice(0, 4)), month: Number(m.slice(5, 7)) }
}

export function makeMonth(year: number, month: number): Month {
  return `${year}-${pad(month)}`
}

export function addMonths(m: Month, n: number): Month {
  const { year, month } = parseMonth(m)
  const idx = year * 12 + (month - 1) + n
  return makeMonth(Math.floor(idx / 12), (((idx % 12) + 12) % 12) + 1)
}

/** Antal måneder fra a til b (b − a). */
export function monthDiff(a: Month, b: Month): number {
  const pa = parseMonth(a)
  const pb = parseMonth(b)
  return (pb.year - pa.year) * 12 + (pb.month - pa.month)
}

/** Alle måneder fra a til og med b. Tom liste hvis b < a. */
export function monthRange(a: Month, b: Month): Month[] {
  const out: Month[] = []
  for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m)
  return out
}

export function monthOf(date: ISODate): Month {
  return date.slice(0, 7)
}

export function monthNumber(m: Month): number {
  return parseMonth(m).month
}

export function yearOf(m: Month | ISODate): number {
  return Number(m.slice(0, 4))
}

export function daysInMonth(m: Month): number {
  const { year, month } = parseMonth(m)
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** "december 2026" */
export function formatMonth(m: Month): string {
  const { year, month } = parseMonth(m)
  return `${NAMES[month - 1]} ${year}`
}

/** "dec. 2026" */
export function formatMonthShort(m: Month): string {
  const { year, month } = parseMonth(m)
  return `${SHORT[month - 1]} ${year}`
}

/** "december" (uden år) */
export function monthName(m: Month): string {
  return NAMES[parseMonth(m).month - 1]
}

/** De 12 måneder i et år. */
export function yearMonths(year: number): Month[] {
  return Array.from({ length: 12 }, (_, i) => makeMonth(year, i + 1))
}

/** Dato som "YYYY-MM-DD". */
export function makeDate(m: Month, day: number): ISODate {
  return `${m}-${pad(day)}`
}

/** Lægger dage til en ISO-dato (kalenderdage, uden tidszone-problemer). */
export function addDays(d: ISODate, n: number): ISODate {
  const dt = new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)) + n))
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

/** "3. dec." / "3. dec. 2026" */
export function formatDate(d: ISODate, withYear = false): string {
  const m = monthOf(d)
  const short = SHORT[parseMonth(m).month - 1]
  return `${Number(d.slice(8, 10))}. ${short}${withYear ? ` ${yearOf(d)}` : ''}`
}
