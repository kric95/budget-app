import { describe, expect, it } from 'vitest'
import { changePaymentAgreement } from '../actions'
import { expectedCharge, postMonthly } from '../../engine/budget'
import { expectedTransfer, poolControlIssues } from '../../engine/pools'
import { makeData, makeLine, makePool, makePost } from '../../engine/__tests__/helpers'

function data() {
  return makeData({
    transferLines: [makeLine('la', 'a', [['2030-01', 600]]), makeLine('lb', 'b', [['2030-01', 600]])],
    posts: [makePost('loan', 'p', [['2030-01', 1000]], { type: 'months', months: [3, 6, 9, 12] }), makePost('x', 'p', [['2030-01', 200]])],
    pools: [
      makePool([
        { from: '2030-01', amounts: { la: 600, lb: 600 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' },
        { from: '2031-06', amounts: { la: 600, lb: 600 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' },
      ]),
    ],
  })
}

describe('ny betalingsaftale (omlagt lån)', () => {
  it('kvartalsvis → månedlig fra januar, med nyt beløb', () => {
    const r = changePaymentAgreement(data(), {
      postId: 'loan', lastMonth: '2030-11', start: '2031-01', newMonthly: 120000,
      schedule: { type: 'monthly' }, name: 'Lån (ny aftale)',
    })
    const d = r.data
    const old = d.posts.find((p) => p.id === 'loan')!
    const fresh = d.posts.find((p) => p.id === r.newPostId)!
    // Gammel aftale: uændret historik, 0 fra december, ophørt
    expect(postMonthly(old, '2030-11')).toBe(100000)
    expect(postMonthly(old, '2030-12')).toBe(0)
    expect(expectedCharge(old, '2030-09')).toBe(300000)
    expect(old.archived).toBe(true)
    // Ny aftale: månedlig fra januar
    expect(fresh.schedule).toEqual({ type: 'monthly' })
    expect(fresh.amounts).toEqual([{ from: '2031-01', monthly: 1200 }])
    expect(expectedCharge(fresh, '2031-01')).toBe(120000)
    expect(expectedCharge(fresh, '2030-12')).toBe(0)
    // Overførsler: −1000 i dec (delt 50/50), +1200 i jan
    expect(expectedTransfer(d, 'la', '2030-12')).toBe(10000)
    expect(expectedTransfer(d, 'la', '2031-01')).toBe(70000)
    // Alle aftaler går stadig op
    expect(poolControlIssues(d)).toEqual([])
  })
})
