// Golden-tests mod facit fra Excel. Filerne ligger i det PRIVATE data-repo og findes ikke i CI,
// så testene springes over dér. Ingen tal fra facit står i denne fil.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseBudgetData } from '../../schema'
import type { BudgetData } from '../../types'
import {
  bankAmount, deviation, expectedTransfer, fromOre, modelledMonthEnd, paidCategoryYear,
  poolBudget, poolControlIssues, totalBudget, yearMonths, yearBudget,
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
})
