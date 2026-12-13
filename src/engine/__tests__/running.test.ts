import { describe, expect, it } from 'vitest'
import { runningBalance } from '../running'
import { reviewMonth } from '../review'
import { categorize } from '../matching'
import type { Allocation, Transaction } from '../../types'
import { makeData, makePool, makePost } from './helpers'

let n = 0
const tx = (date: string, amount: number, a: Allocation[]): Transaction => ({ id: `t${++n}`, date, amount, text: 'T', balance: 1, source: 'nordea-csv', seq: n, allocations: a, status: 'confirmed' })
const post = (amount: number, month: string): Allocation => ({ kind: 'post', postId: 'ev', amount, month })

function data() {
  const ev = makePost('ev', 'p', [['2030-01', 500]])
  ev.flagMode = 'none'
  ev.runningFrom = '2030-12'
  return makeData({
    posts: [ev], pools: [makePool([{ from: '2030-01', amounts: { lb: 500 }, changeShares: { a: 0, b: 1 }, roundPersonId: 'b' }])],
    rules: [{ id: 'r', match: { textContains: ['EL TIL BIL'], direction: 'in' }, target: { kind: 'post', postId: 'ev' }, source: 'manual' }],
  })
}

describe('løbende saldo (El til bil)', () => {
  it('budget + indbetalinger − træk, ført videre', () => {
    const d = data()
    d.transactions.push(
      tx('2030-11-02', -300, [post(-300, '2030-11')]), // før start – tæller ikke
      tx('2030-12-01', -202.54, [post(-202.54, '2030-12')]),
      tx('2031-01-02', -900, [post(-900, '2031-01')]),
      tx('2031-01-15', 150, [post(150, '2031-01')]),
    )
    const r = runningBalance(d, d.posts[0], '2031-01')!
    expect(r.opening).toBe(0) // træk før start tæller ikke
    expect(r.months.map((m) => m.balance)).toEqual([29746, 29746 + 50000 + 15000 - 90000])
    expect(r.balance).toBe(4746)
    const r2 = runningBalance(d, d.posts[0], '2031-02')!
    expect(r2.balance).toBe(54746)
  })

  it('gennemgangen melder "mangler" når saldoen er negativ', () => {
    const d = data()
    d.transactions.push(tx('2030-12-01', -800, [post(-800, '2030-12')]))
    const v = reviewMonth(d, '2030-12', '2030-12-10', { role: 'admin', personId: 'a' }).variable[0]
    expect(v.running?.balance).toBe(-30000)
    expect(v.handled).toBe(false)
    d.transactions.push(tx('2030-12-05', 300, [post(300, '2030-12')]))
    expect(reviewMonth(d, '2030-12', '2030-12-10', { role: 'admin', personId: 'a' }).pending.variable).toBe(0)
  })

  it('indbetaling med teksten "el til bil" kategoriseres i den måned den betales', () => {
    expect(categorize(data(), { date: '2031-01-15', amount: 150, text: 'El til bil' }).allocations).toEqual([post(150, '2031-01')])
  })

  it('indbetalinger før start føres med som startbeløb', () => {
    const d = data()
    d.transactions.push(tx('2030-10-30', 100, [post(100, '2030-10')]), tx('2030-12-01', -202.54, [post(-202.54, '2030-12')]))
    const r = runningBalance(d, d.posts[0], '2030-12')!
    expect(r.opening).toBe(10000)
    expect(r.balance).toBe(10000 + 50000 - 20254)
  })
})
