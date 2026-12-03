import { describe, expect, it } from 'vitest'
import { yearSettlement } from '../settlement'
import { modelledMonthEnd } from '../balance'
import { buildHistory } from '../history'
import { makeData, makeLine, makePool, makePost } from './helpers'

function data() {
  return makeData({
    transferLines: [makeLine('la', 'a', [['2030-01', 100]]), makeLine('lb', 'b', [['2030-01', 60], ['2030-07', 50]])],
    posts: [makePost('x', 'p', [['2030-01', 150]])],
    pools: [
      makePool([{ from: '2030-01', amounts: { la: 100, lb: 50 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' }]),
    ],
  })
}

describe('settlement', () => {
  it('b overfører 10 kr. for meget i jan–jun', () => {
    const s = yearSettlement(data(), 2030, '2030-03-10')
    const b = s.persons.find((p) => p.personId === 'b')!
    expect(b.toDate).toBe(-3000)
    expect(b.fullYear).toBe(-6000)
    expect(s.proposals).toEqual([{ personId: 'b', month: '2031-01', amount: -6000, reason: 'Udligning af 2030' }])
  })
})

describe('balance', () => {
  it('beregnet månedsslut: primo + overførsler − trukket', () => {
    const d = data()
    d.transactions.push({
      id: 't1', date: '2030-01-05', amount: -150, text: 'x', balance: null, source: 'excel', seq: 0,
      allocations: [{ kind: 'post', postId: 'x', amount: -150, month: '2030-01' }], status: 'confirmed',
    })
    const end = modelledMonthEnd(d)
    expect(end['2030-01']).toBe(100000 + 16000 - 15000)
    expect(end['2030-02']).toBe(101000 + 16000)
    expect(Object.keys(end)).toHaveLength(10)
  })
})

describe('history', () => {
  it('bank-version giver en linje', () => {
    const h = buildHistory(data())
    expect(h).toHaveLength(1)
    expect(h[0].title).toBe('Bo – lb: 60 → 50 kr. fra jul. 2030')
  })
})
