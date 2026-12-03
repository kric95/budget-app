import { describe, expect, it } from 'vitest'
import { ChangeError, applyPostChange, previewPostChange } from '../changes'
import { expectedTransfer, poolControlIssues } from '../pools'
import { toOre } from '../money'
import { makeData, makeLine, makePool, makePost } from './helpers'

function base() {
  return makeData({
    transferLines: [makeLine('la', 'a', [['2030-01', 100]]), makeLine('lb', 'b', [['2030-01', 50]])],
    posts: [makePost('x', 'p', [['2030-01', 100]]), makePost('y', 'p', [['2030-01', 50]])],
    pools: [
      makePool([
        { from: '2030-01', amounts: { la: 100, lb: 50 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' },
        { from: '2030-06', amounts: { la: 80, lb: 70 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' },
      ]),
    ],
  })
}

describe('changes', () => {
  it('ændring i en måned med eksisterende aftale holder kontrollen', () => {
    const d = applyPostChange(base(), 'x', toOre(125), '2030-06', { mode: 'rule' })
    expect(poolControlIssues(d)).toEqual([])
    // +25 delt 50/50, b afrundes: 70 + 12,5 = 82,5 → 83; a får resten (12)
    expect(expectedTransfer(d, 'lb', '2030-06')).toBe(8300)
    expect(expectedTransfer(d, 'la', '2030-06')).toBe(9200)
    // Før ændringen er uændret
    expect(expectedTransfer(d, 'la', '2030-05')).toBe(10000)
  })

  it('ændring før en senere aftale: den senere aftale følger med', () => {
    const p = previewPostChange(base(), 'x', toOre(120), '2030-03', { mode: 'rule' })
    expect(poolControlIssues(p.newData)).toEqual([])
    expect(p.lineDeltas).toEqual({ la: 1000, lb: 1000 })
    expect(expectedTransfer(p.newData, 'la', '2030-03')).toBe(11000)
    expect(expectedTransfer(p.newData, 'la', '2030-06')).toBe(9000)
    const la = p.lines.find((l) => l.lineId === 'la')!
    expect(la).toMatchObject({ before: 10000, after: 11000, bankNow: 10000 })
  })

  it('anden fordeling uden aftale i måneden opretter en ny aftale', () => {
    const d = applyPostChange(base(), 'x', toOre(130), '2030-03', {
      mode: 'custom',
      personDeltas: { a: 0, b: toOre(30) },
    })
    expect(d.pools[0].anchors.map((a) => a.from)).toEqual(['2030-01', '2030-03', '2030-06'])
    expect(d.pools[0].anchors[1].amounts).toEqual({ la: 100, lb: 80 })
    expect(d.pools[0].anchors[2].amounts).toEqual({ la: 80, lb: 100 })
    expect(poolControlIssues(d)).toEqual([])
  })

  it('anden fordeling skal summe til ændringen', () => {
    expect(() =>
      previewPostChange(base(), 'x', toOre(130), '2030-03', { mode: 'custom', personDeltas: { a: 0, b: toOre(20) } }),
    ).toThrow(ChangeError)
  })

  it('senere beløbsversion bevares og rapporteres', () => {
    const data = base()
    data.posts[0].amounts.push({ from: '2030-09', monthly: 200 })
    data.pools[0].anchors.push({
      from: '2030-10', amounts: { la: 130, lb: 120 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b',
    })
    const p = previewPostChange(data, 'x', toOre(110), '2030-03', { mode: 'rule' })
    expect(p.laterVersionFrom).toBe('2030-09')
    expect(p.newData.posts[0].amounts.map((v) => [v.from, v.monthly])).toEqual([
      ['2030-01', 100], ['2030-03', 110], ['2030-09', 200],
    ])
    expect(poolControlIssues(p.newData)).toEqual([])
    // aftalen i oktober er uberørt, da budgettet dér ikke ændrer sig
    expect(p.newData.pools[0].anchors[2].amounts).toEqual({ la: 130, lb: 120 })
    // data er ikke ændret
    expect(data.posts[0].amounts).toHaveLength(2)
  })
})
