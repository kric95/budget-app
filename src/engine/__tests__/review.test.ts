import { describe, expect, it } from 'vitest'
import { reviewMonth, splitByAgreement } from '../review'
import { explainExpectedTransfer } from '../pools'
import type { Allocation, BudgetData, Transaction } from '../../types'
import { makeData, makeLine, makePool, makePost } from './helpers'

const ADMIN = { role: 'admin' as const, personId: 'a' }
let n = 0
const tx = (date: string, amount: number, allocations: Allocation[]): Transaction =>
  ({ id: `t${++n}`, date, amount, text: 'T', balance: 1, source: 'nordea-csv', seq: n, allocations, status: 'auto' })
const post = (postId: string, amount: number, month: string): Allocation => ({ kind: 'post', postId, amount, month })

function base(): BudgetData {
  const el = makePost('el', 'p', [['2030-01', 500]])
  el.flagMode = 'none'
  const ida = makePost('idaonly', 'q', [['2030-01', 300]])
  ida.flagMode = 'none'
  return makeData({
    transferLines: [makeLine('la', 'a', [['2030-01', 300]]), makeLine('lb', 'b', [['2030-01', 600]])],
    posts: [makePost('net', 'p', [['2030-01', 100], ['2030-12', 110]]), el, ida],
    pools: [
      makePool([{ from: '2030-01', amounts: { la: 300, lb: 300 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' }]),
      { id: 'q', name: 'Q', defaultLines: { a: 'la', b: 'lb' }, anchors: [{ from: '2030-01', amounts: { lb: 300 }, changeShares: { a: 0, b: 1 }, roundPersonId: 'b' }] },
    ],
  })
}

describe('reviewMonth', () => {
  it('faste betalinger sammenlignes med sidste betaling og budget', () => {
    const d = base()
    d.transactions.push(tx('2030-11-03', -100, [post('net', -100, '2030-11')]), tx('2030-12-03', -110, [post('net', -110, '2030-12')]))
    const r = reviewMonth(d, '2030-12', '2030-12-10', ADMIN)
    expect(r.fixed[0]).toMatchObject({ status: 'changed', vsPrevious: 1000, vsBudget: 0, previous: { month: '2030-11', amount: 10000 } })
    expect(r.pending.fixed).toBe(1)
    d.dismissedFlags.push(r.fixed[0].key)
    expect(reviewMonth(d, '2030-12', '2030-12-10', ADMIN).pending.fixed).toBe(0)
  })

  it('ny pris: ændret siden sidst OG uden for budget', () => {
    const d = base()
    d.transactions.push(tx('2030-11-03', -100, [post('net', -100, '2030-11')]), tx('2030-12-03', -125, [post('net', -125, '2030-12')]))
    expect(reviewMonth(d, '2030-12', '2030-12-10', ADMIN).fixed[0]).toMatchObject({ status: 'new-price', suggestedMonthly: 12500 })
  })

  it('variabel udgift over budget → engangsbeløb næste måned efter aftalen', () => {
    const d = base()
    d.transactions.push(tx('2030-12-01', -652.37, [post('el', -652.37, '2030-12')]), tx('2030-12-01', -350, [post('idaonly', -350, '2030-12')]))
    const r = reviewMonth(d, '2030-12', '2030-12-10', ADMIN)
    const el = r.variable.find((v) => v.post.id === 'el')!
    expect(el).toMatchObject({ over: 15237, correctionMonth: '2031-01' })
    expect(el.perPerson).toEqual({ b: 7600, a: 7637 }) // b afrundes til hele kr., a får resten
    expect(r.variable.find((v) => v.post.id === 'idaonly')!.perPerson).toEqual({ b: 5000 })
    expect(r.pending.variable).toBe(2)
  })

  it('variabel udgift under budget kræver intet', () => {
    const d = base()
    d.transactions.push(tx('2030-12-01', -400, [post('el', -400, '2030-12')]))
    expect(reviewMonth(d, '2030-12', '2030-12-10', ADMIN).pending.variable).toBe(0)
  })

  it('overførsel der ikke passer kan tjekkes af', () => {
    const d = base()
    d.transferLines[0].bankAmounts = [{ from: '2030-01', amount: 250 }]
    const la = (r: ReturnType<typeof reviewMonth>) => r.transfers.filter((t) => t.line.id === 'la' && !t.seen)
    const r = reviewMonth(d, '2030-12', '2030-12-10', ADMIN)
    expect(la(r).map((t) => [t.kind, t.expected, t.bank])).toEqual([['setup', 30500, 25000]])
    d.dismissedFlags.push(la(r)[0].key)
    expect(la(reviewMonth(d, '2030-12', '2030-12-10', ADMIN))).toEqual([])
  })

  it('splitByAgreement', () => {
    expect(splitByAgreement(base(), base().posts[0], '2030-12', 10000)).toEqual({ b: 5000, a: 5000 })
  })
})

describe('explainExpectedTransfer', () => {
  it('aftale + ændringer = skal være', () => {
    const d = base()
    const ex = explainExpectedTransfer(d, 'lb', '2030-12')
    const p = ex.find((x) => x.poolId === 'p')!
    expect(p.base).toBe(30000)
    expect(p.steps).toEqual([{ month: '2030-12', delta: 500, posts: [{ name: 'NET', old: 10000, new: 11000 }], share: 0.5 }])
    expect(p.total).toBe(30500)
    expect(ex.find((x) => x.poolId === 'q')!.total).toBe(30000)
  })

  it('modtaget men skal være mere → engangsbeløb + ret fra næste måned', () => {
    const d = base()
    // lb: skal være 605 i dec (net steg), sat op 600, modtaget 600
    d.transactions.push(tx('2030-11-30', 600, [{ kind: 'transferLine', lineId: 'lb', amount: 600, month: '2030-12' }]))
    const r = reviewMonth(d, '2030-12', '2030-12-10', ADMIN).transfers.filter((t) => t.line.id === 'lb')
    expect(r.map((t) => [t.kind, t.month, t.expected, t.received])).toEqual([
      ['setup', '2031-01', 60500, null],
      ['shortfall', '2030-12', 60500, 60000],
    ])
  })

  it('manglende overførsel vurderes kun, hvis importen dækker den forventede dato', () => {
    const d = base()
    d.transactions.push(tx('2030-12-06', -1, [{ kind: 'ignore', amount: -1, month: '2030-12' }]), tx('2030-12-20', -1, [{ kind: 'ignore', amount: -1, month: '2030-12' }]))
    // Standard-timing: den 1. → før første import (6. dec.) → vurderes ikke
    expect(reviewMonth(d, '2030-12', '2030-12-21', ADMIN).transfers.filter((t) => t.kind === 'missing')).toEqual([])
  })
})
