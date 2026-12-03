import Papa from 'papaparse'
import type { ISODate } from '../types'

/** Én bogført række fra Nordea. Beløb i kroner. */
export interface ParsedRow {
  date: ISODate
  amount: number
  text: string
  balance: number | null
}

export interface CsvRowError {
  line: number
  message: string
  raw: string
}

export type CsvParseResult =
  | { ok: true; rows: ParsedRow[]; notBooked: number; errors: CsvRowError[] }
  | { ok: false; error: string }

export const NOT_NORDEA = 'Filen ligner ikke en CSV-eksport fra Nordea'
const REQUIRED = ['Bogføringsdato', 'Beløb', 'Beskrivelse', 'Saldo']

const pad = (s: string) => s.padStart(2, '0')

/** "2026/12/03", "2026-12-03", "03-12-2026" (også med punktum) → ISO, ellers null. */
export function parseCsvDate(s: string): ISODate | null {
  const t = s.trim()
  let y: string, m: string, d: string
  let r = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(t)
  if (r) [, y, m, d] = r
  else if ((r = /^(\d{1,2})[-.](\d{1,2})[-.](\d{4})$/.exec(t))) [, d, m, y] = r
  else return null
  const mi = Number(m), di = Number(d)
  if (mi < 1 || mi > 12 || di < 1 || di > 31) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/** "1.234,56" / "-3231,00" → tal, ellers null. */
export function parseCsvAmount(s: string): number | null {
  const t = s.trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.').replace(/−/g, '-')
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  return Number(t) + 0
}

/** Navn og Beskrivelse trimmes; ens eller én tom → den ene; ellers "Navn · Beskrivelse". */
export function combineText(navn: string | undefined, beskrivelse: string | undefined): string {
  const a = (navn ?? '').trim()
  const b = (beskrivelse ?? '').trim()
  if (!a) return b
  if (!b || a === b) return a
  return `${a} · ${b}`
}

export function hasNordeaHeader(text: string): boolean {
  const first = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? ''
  const cols = first.split(';').map((c) => c.trim())
  return REQUIRED.every((r) => cols.includes(r))
}

/** Parser teksten fra en Nordea-eksport. Rækkerne returneres i filens rækkefølge (nyeste først). */
export function parseNordeaCsv(text: string): CsvParseResult {
  const clean = text.replace(/^﻿/, '')
  if (!hasNordeaHeader(clean)) return { ok: false, error: NOT_NORDEA }
  const res = Papa.parse<Record<string, string>>(clean, {
    delimiter: ';',
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.replace(/^﻿/, '').trim(),
  })
  const rows: ParsedRow[] = []
  const errors: CsvRowError[] = []
  let notBooked = 0
  res.data.forEach((r, i) => {
    const line = i + 2
    const raw = Object.values(r).join(';')
    const date = parseCsvDate(r['Bogføringsdato'] ?? '')
    if (!date) {
      notBooked++
      return
    }
    const valuta = (r['Valuta'] ?? '').trim()
    if (valuta && valuta !== 'DKK') {
      errors.push({ line, message: `Valuta ${valuta} understøttes ikke`, raw })
      return
    }
    const amount = parseCsvAmount(r['Beløb'] ?? '')
    if (amount === null) {
      errors.push({ line, message: 'Beløbet kunne ikke læses', raw })
      return
    }
    const saldoRaw = (r['Saldo'] ?? '').trim()
    const balance = saldoRaw === '' ? null : parseCsvAmount(saldoRaw)
    if (saldoRaw !== '' && balance === null) {
      errors.push({ line, message: 'Saldoen kunne ikke læses', raw })
      return
    }
    rows.push({ date, amount, text: combineText(r['Navn'], r['Beskrivelse']), balance })
  })
  return { ok: true, rows, notBooked, errors }
}

/** Læser bytes: først UTF-8; findes headeren ikke, prøves windows-1252. */
export function decodeCsvBytes(bytes: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8').decode(bytes)
  if (hasNordeaHeader(utf8)) return utf8
  return new TextDecoder('windows-1252').decode(bytes)
}

export async function readCsvFile(file: File): Promise<CsvParseResult> {
  const text = await file.text()
  if (hasNordeaHeader(text)) return parseNordeaCsv(text)
  return parseNordeaCsv(decodeCsvBytes(new Uint8Array(await file.arrayBuffer())))
}
