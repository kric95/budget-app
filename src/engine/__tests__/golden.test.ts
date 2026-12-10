// Golden-tests mod facit fra Excel. Filerne ligger i det PRIVATE data-repo og findes ikke i CI,
// så testene springes over dér. Ingen tal fra facit står i denne fil.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseBudgetData } from '../../schema'
import type { BudgetData } from '../../types'
import { addBankVersion } from '../../state/actions'
import {
  bankAmount, deviation, expectedTransfer, fromOre, latestActualBalance, modelledMonthEnd, paidCategoryYear,
  parseNordeaCsv, planImport, applyImport, received, computeFlags, applyPostChange, toOre,
  actualBalanceSeries, forecast, yearSettlement, roundKrOre, poolBudget, poolControlIssues, totalBudget, yearMonths, yearBudget,
} from '../index'

const here = fileURLToPath(new URL('.', import.meta.url))
const dir = process.env.BUDGET_FIXTURES ?? resolve(here, '../../../../budget-app-data/fixtures')
const TOL = 0.005

type Golden = {
  months: string[]
  expectedTransfer: Record<string, number[]>
  bankAmount: Record<string, number[]>
  deviation: Record<string, number[]>
  deviationYear: Record<string, number>
  deviationYearPerson: Record<string, number>
  poolBudget: Record<string, number[]>
  totalBudgetPerMonth: number[]
  yearBudget2026: number
  balanceEndOfMonthModelled: Record<string, number>
  paidPerCategory2026: Record<string, number>
  csvImport: {
    file: string
    rows: number
    skippedBeforeImportStart: number
    new: number
    duplicatesOnSecondImport: number
    autoCategorized: number
    needsReview: number
    needsReviewTexts: string[]
    transferMonthAssignment: Record<string, string>
    receivedDecember: Record<string, number>
    latestBalance: { date: string; amount: number }
    amountFlags: { postId: string; month: string; expected: number; actual: number }[]
    unexpectedMonthFlags: { postId: string; month: string; actual: number }[]
  }
}

function close(actualOre: number, expectedKr: number, label: string) {
  const a = fromOre(actualOre)
  if (Math.abs(a - expectedKr) > TOL) expect.fail(`${label}: fik ${a}, forventede ${expectedKr}`)
}

describe.skipIf(!existsSync(dir))('golden 2026 (rigtige data)', () => {
  const load = (f: string) => JSON.parse(readFileSync(resolve(dir, f), 'utf-8').replace(/^﻿/, ''))
  // Indlæses først i beforeAll, så intet læses, når testene springes over (CI).
  let parsed: ReturnType<typeof parseBudgetData>
  let golden: Golden
  let data: BudgetData
  beforeAll(() => {
    parsed = parseBudgetData(load('budget-seed-2026.json'))
    golden = load('golden-2026.json') as Golden
    data = (parsed.ok ? parsed.data : null) as BudgetData
  })
  const year = 2026
  const line = (id: string) => data.transferLines.find((l) => l.id === id)!

  it('0. seed validerer mod skemaet', () => {
    expect(parsed.ok ? [] : parsed.issues).toEqual([])
    expect(golden.months).toEqual(yearMonths(year))
  })

  it('1. expectedTransfer for alle linjer × måneder', () => {
    for (const [lineId, vals] of Object.entries(golden.expectedTransfer))
      golden.months.forEach((m, i) => close(expectedTransfer(data, lineId, m), vals[i], `${lineId} ${m}`))
  })

  it('2. bankAmount for alle linjer × måneder', () => {
    for (const [lineId, vals] of Object.entries(golden.bankAmount))
      golden.months.forEach((m, i) => close(bankAmount(line(lineId), m), vals[i], `${lineId} ${m}`))
  })

  it('3. deviation pr. linje × måned, årssummer pr. linje og person', () => {
    for (const [lineId, vals] of Object.entries(golden.deviation))
      golden.months.forEach((m, i) => close(deviation(data, line(lineId), m), vals[i], `${lineId} ${m}`))
    for (const [lineId, v] of Object.entries(golden.deviationYear)) {
      const sum = golden.months.reduce((s, m) => s + deviation(data, line(lineId), m), 0)
      close(sum, v, `år ${lineId}`)
    }
    for (const [pid, v] of Object.entries(golden.deviationYearPerson)) {
      const sum = data.transferLines
        .filter((l) => l.personId === pid)
        .reduce((s, l) => s + golden.months.reduce((ss, m) => ss + deviation(data, l, m), 0), 0)
      close(sum, v, `år ${pid}`)
    }
  })

  it('4. poolBudget pr. pulje × måned, samlet månedsbudget og årsbudget', () => {
    for (const [poolId, vals] of Object.entries(golden.poolBudget))
      golden.months.forEach((m, i) => close(poolBudget(data, poolId, m), vals[i], `${poolId} ${m}`))
    golden.months.forEach((m, i) => close(totalBudget(data, m), golden.totalBudgetPerMonth[i], `total ${m}`))
    close(data.posts.reduce((s, p) => s + yearBudget(p, year), 0), golden.yearBudget2026, 'årsbudget')
  })

  it('5. beregnet månedsslut-saldo før CSV', () => {
    const end = modelledMonthEnd(data)
    expect(Object.keys(end)).toEqual(Object.keys(golden.balanceEndOfMonthModelled))
    for (const [m, v] of Object.entries(golden.balanceEndOfMonthModelled)) close(end[m], v, `saldo ${m}`)
  })

  it('6. trukket pr. kategori', () => {
    for (const [cat, v] of Object.entries(golden.paidPerCategory2026))
      close(paidCategoryYear(data, cat, year), v, `trukket ${cat}`)
  })

  it('7. alle aftaler passer med puljens budget (ingen POOL_CONTROL)', () => {
    expect(poolControlIssues(data)).toEqual([])
  })

  it('8. CSV-import af Nordea-eksemplet', () => {
    const g = golden.csvImport
    const csv = parseNordeaCsv(readFileSync(resolve(dir, g.file), 'utf-8'))
    if (!csv.ok) throw new Error(csv.error)
    expect(csv.errors).toEqual([])
    const plan = planImport(data, csv.rows, 'imp-golden')
    expect(plan.summary).toMatchObject({
      rows: g.rows, skipped: g.skippedBeforeImportStart, new: g.new, duplicates: 0,
      autoCategorized: g.autoCategorized, needsReview: g.needsReview,
    })
    expect(plan.transactions.filter((t) => t.status === 'needs-review').map((t) => t.text).sort())
      .toEqual([...g.needsReviewTexts].sort())
    // Overførslers måned: "Tekst (dato)" → måned
    for (const [label, month] of Object.entries(g.transferMonthAssignment)) {
      const [, text, date] = /^(.*) \((\d{4}-\d{2}-\d{2})\)$/.exec(label)!
      const tx = plan.transactions.find((t) => t.text === text && t.date === date)
      expect(tx?.allocations[0]?.month, label).toBe(month)
    }
    const after = applyImport(data, plan, g.file, '2026-12-03T12:00:00Z')
    for (const [lineId, v] of Object.entries(g.receivedDecember)) {
      const r = received(after, lineId, '2026-12')
      expect(r, lineId).not.toBeNull()
      close(r!, v, `modtaget dec ${lineId}`)
      close(bankAmount(after.transferLines.find((l) => l.id === lineId)!, '2026-12'), v, `bank dec ${lineId}`)
    }
    const lb = latestActualBalance(after)!
    expect(lb.date).toBe(g.latestBalance.date)
    close(lb.balance, g.latestBalance.amount, 'seneste saldo')
    // Anden import af samme fil
    const again = planImport(after, csv.rows)
    expect(again.summary.new).toBe(0)
    expect(again.summary.duplicates).toBe(g.duplicatesOnSecondImport)
    expect(parseBudgetData(JSON.parse(JSON.stringify(after))).ok).toBe(true)
  })

  function imported(): BudgetData {
    const csv = parseNordeaCsv(readFileSync(resolve(dir, golden.csvImport.file), 'utf-8'))
    if (!csv.ok) throw new Error(csv.error)
    return applyImport(data, planImport(data, csv.rows, 'imp-golden'), golden.csvImport.file, '2026-12-03T12:00:00Z')
  }
  const TODAY = '2026-12-03'
  const ADMIN = { role: 'admin' as const, personId: 'kristoffer' }

  it('9. flag efter import (today = 2026-12-03)', () => {
    const flags = computeFlags(imported(), TODAY, ADMIN)
    const amount = flags.filter((f) => f.type === 'AMOUNT_CHANGED').map((f) => f.key).sort()
    expect(amount).toEqual(golden.csvImport.amountFlags.map((a) => `AMOUNT_CHANGED:${a.postId}:${a.month}`).sort())
    for (const a of golden.csvImport.amountFlags) {
      const f = flags.find((x) => x.key === `AMOUNT_CHANGED:${a.postId}:${a.month}`)!
      const action = f.primary!.action as { newMonthly: number }
      const post = data.posts.find((p) => p.id === a.postId)!
      const factor = post.schedule.type === 'monthly' ? 1 : 12 / post.schedule.months.length
      expect(action.newMonthly).toBe(Math.round(toOre(a.actual) / factor))
    }
    expect(flags.filter((f) => f.type === 'UNEXPECTED_CHARGE').map((f) => f.key))
      .toEqual(golden.csvImport.unexpectedMonthFlags.map((u) => `UNEXPECTED_CHARGE:${u.postId}:${u.month}`))
    const inbox = flags.find((f) => f.type === 'INBOX')
    expect(inbox?.title).toContain(String(golden.csvImport.needsReview))
    expect(flags.filter((f) => f.type === 'TRANSFER_SETUP_MISMATCH')).toEqual([])
    expect(flags.filter((f) => f.type === 'POOL_CONTROL')).toEqual([])
  })

  it('10. scenarie: Santander-ændring → ret overførsel → væk', () => {
    const a = golden.csvImport.amountFlags.find((x) => x.postId === 'bil-afbetaling-santander')!
    const d1 = applyPostChange(imported(), a.postId, toOre(a.actual), a.month, { mode: 'rule' })
    close(expectedTransfer(d1, 'ida-bil-afbetaling', a.month), a.actual, 'skal være efter ændring')
    const f1 = computeFlags(d1, TODAY, ADMIN)
    expect(f1.filter((f) => f.type === 'TRANSFER_SETUP_MISMATCH').map((f) => f.key.split(':')[1])).toEqual(['ida-bil-afbetaling'])
    expect(f1.some((f) => f.key === `AMOUNT_CHANGED:${a.postId}:${a.month}`)).toBe(false)
    expect(f1.filter((f) => f.type === 'POOL_CONTROL')).toEqual([])
    const d2 = addBankVersion(d1, 'ida-bil-afbetaling', a.month, a.actual)
    expect(computeFlags(d2, TODAY, ADMIN).filter((f) => f.type === 'TRANSFER_SETUP_MISMATCH')).toEqual([])
  })

  it('11. saldo efter import: faktisk serie med dykket og en prognose', () => {
    const d = imported()
    const csv = parseNordeaCsv(readFileSync(resolve(dir, golden.csvImport.file), 'utf-8'))
    if (!csv.ok) throw new Error(csv.error)
    const series = actualBalanceSeries(d)
    expect(series).toHaveLength(golden.csvImport.rows)
    // Laveste faktiske saldo = laveste saldo i CSV-filen
    const minCsv = Math.min(...csv.rows.map((r) => r.balance!))
    close(Math.min(...series.map((p) => p.balance)), minCsv, 'faktisk dyk')
    const f = forecast(d, TODAY, 120)!
    expect(f.start.date).toBe(golden.csvImport.latestBalance.date)
    expect(f.points.length).toBeGreaterThan(10)
  })

  it('12. årsopgørelse 2026 og forslag til udligning i januar 2027', () => {
    const s = yearSettlement(imported(), 2026, '2026-12-31')
    for (const [pid, v] of Object.entries(golden.deviationYearPerson)) {
      close(s.persons.find((p) => p.personId === pid)!.fullYear, v, `år ${pid}`)
      const prop = s.proposals.find((p) => p.personId === pid)
      const want = roundKrOre(toOre(v))
      if (want === 0) expect(prop).toBeUndefined()
      else expect(prop).toMatchObject({ month: '2027-01', amount: want })
    }
  })
})
