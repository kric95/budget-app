import { describe, expect, it } from 'vitest'
import { openPayouts, personExpected, transferStatus } from '../transfers'
import { lastCharge } from '../paid'
import { anchorRuleText, poolAmountsByPerson } from '../pools'
import type { Transaction } from '../../types'
import { makeData, makeLine, makePool, makePost } from './helpers'

function data(bankB = 50) {
  return makeData({
    transferLines: [makeLine('la', 'a', [['2030-01', 100]]), makeLine('lb', 'b', [['2030-01', bankB]])],
    posts: [makePost('x', 'p', [['2030-01', 150]])],
    pools: [makePool([{ from: '2030-01', amounts: { la: 100, lb: 50 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' }])],
  })
}
const tx = (id: string, date: string, amount: number, alloc: Transaction['allocations']): Transaction => ({
  id, date, amount, text: id, balance: 0, source: 'nordea-csv', seq: 1, allocations: alloc, status: 'auto',
})

describe('transferStatus', () => {
  const la = () => data().transferLines[0]
  it('skal rettes når skal være ≠ sat op', () => {
    const d = data(40)
    const s = transferStatus(d, d.transferLines[1], '2030-12', '2030-12-10', null)
    expect(s).toMatchObject({ kind: 'fix', diff: 1000 })
  })
  it('før importstart: antaget', () => {
    expect(transferStatus(data(), la(), '2030-05', '2030-12-10', null).kind).toBe('assumed')
  })
  it('modtaget / afviger', () => {
    const d = data()
    d.transactions.push(tx('t', '2030-12-01', 100, [{ kind: 'transferLine', lineId: 'la', amount: 100, month: '2030-12' }]))
    expect(transferStatus(d, d.transferLines[0], '2030-12', '2030-12-10', '2030-12-01').kind).toBe('received')
    d.transactions[0].allocations[0].amount = 90
    expect(transferStatus(d, d.transferLines[0], '2030-12', '2030-12-10', '2030-12-01')).toMatchObject({ kind: 'differs', diff: -1000 })
  })
  it('modtaget men budgettet er ændret bagefter → afviger (ikke "skal rettes")', () => {
    const d = data(40) // sat op 40, skal være 50
    d.transactions.push(tx('t2', '2030-12-01', 40, [{ kind: 'transferLine', lineId: 'lb', amount: 40, month: '2030-12' }]))
    expect(transferStatus(d, d.transferLines[1], '2030-12', '2030-12-10', '2030-12-01')).toMatchObject({ kind: 'differs', diff: -1000 })
  })
  it('ikke modtaget kræver at importen dækker måneden', () => {
    expect(transferStatus(data(), la(), '2030-12', '2030-12-10', '2030-12-06').kind).toBe('missing')
    expect(transferStatus(data(), la(), '2030-12', '2030-12-10', '2030-12-03').kind).toBe('pending')
    expect(transferStatus(data(), la(), '2030-12', '2030-12-04', '2030-12-04').kind).toBe('pending')
    expect(transferStatus(data(), la(), '2030-11', '2030-12-04', '2030-12-04').kind).toBe('missing')
  })
})

describe('lastCharge', () => {
  it('finder seneste træk', () => {
    const d = data()
    d.transactions.push(
      tx('a', '2030-11-02', -150, [{ kind: 'post', postId: 'x', amount: -150, month: '2030-11' }]),
      tx('b', '2030-12-02', -160, [{ kind: 'post', postId: 'x', amount: -160, month: '2030-12' }]),
    )
    expect(lastCharge(d, 'x')).toEqual({ date: '2030-12-02', month: '2030-12', amount: 16000 })
    expect(lastCharge(d, 'y')).toBeNull()
  })
})

describe('regeltekster', () => {
  it('50/50 med afrunding', () => {
    const d = data()
    expect(anchorRuleText(d, d.pools[0].anchors[0])).toBe('Ændringer deles 50/50 – Bos del afrundes til hele kroner')
    expect(anchorRuleText(d, { ...d.pools[0].anchors[0], changeShares: { a: 0, b: 1 } })).toBe('Ændringer betales af Bo')
    expect(poolAmountsByPerson(d, 'p', '2030-03')).toEqual({ a: 10000, b: 5000 })
  })
})

describe('udbetalinger', () => {
  it('ændrer ikke personens anbefalede overførsel', () => {
    const d = data()
    d.corrections.push(
      { id: 'u', personId: 'b', month: '2030-12', amount: -100, reason: 'For meget', settled: false, createdAt: '2030-12-01' },
      { id: 'x', personId: 'b', month: '2030-12', amount: 30, reason: 'Ekstra', settled: false, createdAt: '2030-12-01' },
    )
    expect(personExpected(d, 'b', '2030-12')).toBe(5000 + 3000)
    expect(openPayouts(d, 'b', '2030-12')).toBe(10000)
  })

  it('forventet dato før første importerede postering → antaget', () => {
    const d = data()
    // la lærer timing: den 30. for næste måned
    d.transactions.push(tx('t3', '2030-11-30', 100, [{ kind: 'transferLine', lineId: 'la', amount: 100, month: '2030-12' }]))
    // november-overførslen kom 30. okt. – før første import
    expect(transferStatus(d, d.transferLines[0], '2030-11', '2030-12-10', '2030-12-01').kind).toBe('assumed')
  })

  it('afrunding til hele kroner (under 1 kr.) regnes som passende', () => {
    const d = data()
    d.transferLines[1].bankAmounts = [{ from: '2030-01', amount: 50.5 }]
    expect(transferStatus(d, d.transferLines[1], '2030-12', '2030-12-10', null).kind).not.toBe('fix')
    d.transferLines[1].bankAmounts = [{ from: '2030-01', amount: 51 }]
    expect(transferStatus(d, d.transferLines[1], '2030-12', '2030-12-10', null).kind).toBe('fix')
  })
})
