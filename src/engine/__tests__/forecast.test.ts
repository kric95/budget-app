import { describe, expect, it } from 'vitest'
import { forecast } from '../balance'
import { yearSettlement } from '../settlement'
import type { Allocation, BudgetData, Transaction } from '../../types'
import { makeData, makeLine, makePool, makePost } from './helpers'

let n = 0
const tx = (date: string, amount: number, balance: number, allocations: Allocation[]): Transaction =>
  ({ id: `t${++n}`, date, amount, text: 'T', balance, source: 'nordea-csv', seq: n, allocations, status: 'auto' })

function base(): BudgetData {
  return makeData({
    transferLines: [makeLine('la', 'a', [['2030-01', 100]])],
    posts: [makePost('x', 'p', [['2030-01', 100]])],
    pools: [makePool([{ from: '2030-01', amounts: { la: 100 }, changeShares: { a: 1, b: 0 }, roundPersonId: 'a' }])],
  })
}

describe('forecast', () => {
  it('starter i seneste faktiske saldo og bruger lært timing', () => {
    const d = base()
    d.transactions.push(
      tx('2030-11-30', 100, 1100, [{ kind: 'transferLine', lineId: 'la', amount: 100, month: '2030-12' }]), // den 30. for næste måned
      tx('2030-12-10', -100, 1000, [{ kind: 'post', postId: 'x', amount: -100, month: '2030-12' }]),
    )
    const f = forecast(d, '2030-12-12', 60)!
    expect(f.start).toMatchObject({ date: '2030-12-10', balance: 100000, source: 'actual' })
    // Linjen for januar: den 30. dec.; posten for januar: den 10. jan.
    expect(f.points.slice(0, 3).map((p) => [p.date, p.amount])).toEqual([
      ['2030-12-30', 10000],
      ['2031-01-10', -10000],
      ['2031-01-30', 10000],
    ])
    expect(f.points.every((p) => p.date <= '2031-02-08')).toBe(true)
  })

  it('forsinkede hændelser i indeværende måned flyttes til dagen efter; gamle måneder droppes', () => {
    const d = base()
    d.transactions.push(tx('2030-11-05', -100, 900, [{ kind: 'post', postId: 'x', amount: -100, month: '2030-11' }]))
    d.transactions.push(tx('2030-12-20', -1, 899, [{ kind: 'ignore', amount: -1, month: '2030-12' }]))
    const f = forecast(d, '2030-12-21', 10)!
    // x for dec. (den 5.) er ikke kommet → forventes 21. dec.; overførsel (standard den 1.) for dec. ligeså
    expect(f.points.filter((p) => p.date === '2030-12-21').map((p) => p.amount).sort((a, b) => a - b)).toEqual([-10000, 10000])
    // Ingen hændelser for november
    expect(f.points.some((p) => p.date < '2030-12-21')).toBe(false)
  })

  it('laveste punkt og udbetalinger', () => {
    const d = base()
    d.transactions.push(tx('2030-12-02', -1, 50, [{ kind: 'ignore', amount: -1, month: '2030-12' }]))
    d.corrections.push({ id: 'u', personId: 'a', month: '2031-01', amount: -40, reason: 'Udbetaling', settled: false, createdAt: '2030-12-01' })
    const f = forecast(d, '2030-12-03', 40)!
    expect(f.points.some((p) => p.label === 'Udbetaling til Anna' && p.amount === -4000 && p.date === '2031-01-01')).toBe(true)
    expect(f.min.balance).toBeLessThan(5000)
  })

  it('uden CSV: start i beregnet månedsslut', () => {
    const f = forecast(base(), '2030-11-15', 30)!
    expect(f.start).toMatchObject({ date: '2030-10-31', source: 'modelled' })
  })
})

describe('årsopgørelse med udligninger knyttet til året', () => {
  it('udbetaling for årets afvigelse trækkes fra forslaget', () => {
    const d = base()
    d.transferLines[0].bankAmounts = [{ from: '2030-01', amount: 110 }] // 10 for meget hver md. = −120
    expect(yearSettlement(d, 2030, '2030-12-31').proposals).toEqual([{ personId: 'a', month: '2031-01', amount: -12000, reason: 'Udligning af 2030' }])
    d.corrections.push({ id: 'u', personId: 'a', month: '2031-01', amount: -120, reason: 'Udligning af 2030', settled: false, createdAt: '2030-12-31', appliesTo: '2030-12' })
    const s = yearSettlement(d, 2030, '2030-12-31')
    expect(s.persons.find((p) => p.personId === 'a')).toMatchObject({ fullYear: -12000, settled: -12000, remaining: 0 })
    expect(s.proposals).toEqual([])
  })
})
