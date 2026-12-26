import { describe, expect, it } from 'vitest'
import { expectedTransfer, poolAmounts, poolControlIssues } from '../pools'
import { expectedCharge, expectedToDate, poolBudget } from '../budget'
import { makeData, makeLine, makePool, makePost } from './helpers'

const lines = [makeLine('la', 'a'), makeLine('lb', 'b')]

describe('budget', () => {
  it('kvartalsvis post trækkes 3× i trækmånederne', () => {
    const p = makePost('q', 'p', [['2030-01', 100]], { type: 'months', months: [3, 6, 9, 12] })
    expect(expectedCharge(p, '2030-02')).toBe(0)
    expect(expectedCharge(p, '2030-03')).toBe(30000)
    expect(expectedToDate(p, '2030-05')).toBe(30000)
    expect(expectedToDate(p, '2030-06')).toBe(60000)
  })
  it('første træk: intet forventet træk før chargesFrom, men budgettet sparer op', () => {
    const p = makePost('loan', 'p', [['2030-12', 100]], { type: 'months', months: [1, 4, 7, 10] })
    p.chargesFrom = '2031-04'
    expect(expectedCharge(p, '2031-01')).toBe(0)
    expect(expectedCharge(p, '2031-04')).toBe(30000)
    expect(expectedToDate(p, '2031-04')).toBe(30000)
  })
  it('ingen version før første from giver 0', () => {
    const p = makePost('x', 'p', [['2030-05', 100]])
    expect(expectedCharge(p, '2030-04')).toBe(0)
  })
})

describe('pools', () => {
  it('50/50 med afrunding af b: +75 kr. → b +38, a +37', () => {
    const data = makeData({
      transferLines: lines,
      posts: [makePost('x', 'p', [['2030-01', 150], ['2030-02', 225]])],
      pools: [
        makePool([{ from: '2030-01', amounts: { la: 100, lb: 50 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' }]),
      ],
    })
    expect(poolAmounts(data, 'p', '2030-01')).toEqual({ la: 10000, lb: 5000 })
    expect(poolAmounts(data, 'p', '2030-02')).toEqual({ la: 13700, lb: 8800 })
    expect(poolAmounts(data, 'p', '2030-07')).toEqual({ la: 13700, lb: 8800 })
    expect(expectedTransfer(data, 'lb', '2030-02')).toBe(8800)
    expect(poolBudget(data, 'p', '2030-02')).toBe(22500)
  })

  it('share 1 → ingen afrunding (39,82 bevares)', () => {
    const data = makeData({
      transferLines: lines,
      posts: [makePost('x', 'p', [['2030-01', 150], ['2030-03', 189.82]])],
      pools: [
        makePool([{ from: '2030-01', amounts: { la: 100, lb: 50 }, changeShares: { a: 0, b: 1 }, roundPersonId: 'b' }]),
      ],
    })
    expect(poolAmounts(data, 'p', '2030-03')).toEqual({ la: 10000, lb: 8982 })
  })

  it('share 0 → den anden person får hele ændringen', () => {
    const data = makeData({
      transferLines: lines,
      posts: [makePost('x', 'p', [['2030-01', 150], ['2030-03', 179]])],
      pools: [
        makePool([{ from: '2030-01', amounts: { la: 100, lb: 50 }, changeShares: { a: 1, b: 0 }, roundPersonId: 'b' }]),
      ],
    })
    expect(poolAmounts(data, 'p', '2030-03')).toEqual({ la: 12900, lb: 5000 })
  })

  it('ny aftale overtager fra sin måned', () => {
    const data = makeData({
      transferLines: lines,
      posts: [makePost('x', 'p', [['2030-01', 150]])],
      pools: [
        makePool([
          { from: '2030-01', amounts: { la: 100, lb: 50 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' },
          { from: '2030-06', amounts: { la: 75, lb: 75 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' },
        ]),
      ],
    })
    expect(expectedTransfer(data, 'la', '2030-05')).toBe(10000)
    expect(expectedTransfer(data, 'la', '2030-06')).toBe(7500)
    expect(poolAmounts(data, 'p', '2029-12')).toEqual({})
  })

  it('kontrol: aftale hvis sum ikke passer med budgettet', () => {
    const data = makeData({
      transferLines: lines,
      posts: [makePost('x', 'p', [['2030-01', 150]])],
      pools: [
        makePool([{ from: '2030-01', amounts: { la: 100, lb: 0 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' }]),
      ],
    })
    expect(poolControlIssues(data)).toEqual([{ poolId: 'p', from: '2030-01', diff: -5000 }])
  })
})
