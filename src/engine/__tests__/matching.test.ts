import { describe, expect, it } from 'vitest'
import { categorize, planImport, proposeRule, suggestToken, suggestions } from '../matching'
import { allocateTransaction } from '../../state/actions'
import type { Rule } from '../../types'
import { makeData, makeLine, makePool, makePost } from './helpers'

function data() {
  const rules: Rule[] = [
    { id: 'r1', match: { textContains: ['TRYG'], direction: 'out', amountMin: 250, amountMax: 400 }, target: { kind: 'post', postId: 'indbo' }, source: 'seed' },
    { id: 'r2', match: { textContains: ['TRYG'], direction: 'out', amountMin: 600, amountMax: 1000 }, target: { kind: 'post', postId: 'bil' }, source: 'seed' },
    { id: 'r3', match: { textContains: ['LØNKONTO'], direction: 'in' }, target: { kind: 'transferLine', lineId: 'lb' }, source: 'seed' },
    { id: 'r4', match: { textContains: ['STRØM'], direction: 'out' }, target: { kind: 'split', parts: [{ postId: 'ladeboks', amount: 139 }, { postId: 'elbil', amount: 500 }], remainderPostId: 'el' }, source: 'seed' },
    { id: 'r5', match: { textContains: ['NETFLIX'], direction: 'out' }, target: { kind: 'post', postId: 'netflix' }, source: 'seed' },
    { id: 'r6', match: { textContains: ['NETFLIX'], direction: 'out' }, target: { kind: 'post', postId: 'netflix2' }, source: 'seed' },
  ]
  return makeData({
    transferLines: [makeLine('la', 'a', [['2030-01', 100]]), makeLine('lb', 'b', [['2030-01', 6591]])],
    posts: ['indbo', 'bil', 'ladeboks', 'elbil', 'el'].map((id) => makePost(id, 'p', [['2030-01', 300]]))
      .concat([makePost('netflix', 'p', [['2030-01', 109]]), makePost('netflix2', 'p', [['2030-01', 300]])]),
    pools: [makePool([])],
    rules,
  })
}

describe('matching', () => {
  it('to regler med samme tekst skelnes på beløb', () => {
    expect(categorize(data(), { date: '2030-12-01', amount: -311.79, text: 'TRYG' }).allocations[0]).toMatchObject({ postId: 'indbo' })
    expect(categorize(data(), { date: '2030-12-01', amount: -785, text: 'TRYG' }).allocations[0]).toMatchObject({ postId: 'bil' })
    expect(categorize(data(), { date: '2030-12-01', amount: -500, text: 'TRYG' }).status).toBe('needs-review')
  })

  it('overførsel den 30. tæller for næste måned, den 1. for samme', () => {
    expect(categorize(data(), { date: '2030-11-30', amount: 6591, text: 'Fra Lønkonto' }).allocations[0].month).toBe('2030-12')
    expect(categorize(data(), { date: '2030-12-01', amount: 6591, text: 'Fra lønkonto' }).allocations[0].month).toBe('2030-12')
    expect(categorize(data(), { date: '2030-12-24', amount: 6591, text: 'FRA LØNKONTO' }).allocations[0].month).toBe('2030-12')
  })

  it('flere kandidater: nærmeste forventede vinder kun hvis tydeligt bedst', () => {
    expect(categorize(data(), { date: '2030-12-11', amount: -109, text: 'NETFLIX.COM' }).allocations[0]).toMatchObject({ postId: 'netflix' })
    expect(categorize(data(), { date: '2030-12-11', amount: -200, text: 'NETFLIX.COM' }).status).toBe('needs-review')
  })

  it('split: faste dele + rest; forkert fortegn på rest → indbakke', () => {
    const c = categorize(data(), { date: '2030-12-01', amount: -880.81, text: 'STRØM A/S' })
    expect(c.allocations).toEqual([
      { kind: 'post', postId: 'ladeboks', amount: -139, month: '2030-12' },
      { kind: 'post', postId: 'elbil', amount: -500, month: '2030-12' },
      { kind: 'post', postId: 'el', amount: -241.81, month: '2030-12' },
    ])
    expect(categorize(data(), { date: '2030-12-01', amount: -600, text: 'STRØM' }).status).toBe('needs-review')
  })

  it('import: dubletter, før startdato og seq', () => {
    const d = data()
    d.settings.importStartDate = '2030-11-01'
    const rows = [
      { date: '2030-12-01', amount: -311.79, text: 'TRYG', balance: 100 },
      { date: '2030-12-01', amount: -5, text: 'UKENDT', balance: 411.79 },
      { date: '2030-10-30', amount: -5, text: 'GAMMEL', balance: 416.79 },
    ]
    const p = planImport(d, rows, 'imp-1')
    expect(p.summary).toMatchObject({ rows: 3, new: 2, skipped: 1, duplicates: 0, autoCategorized: 1, needsReview: 1 })
    expect(p.transactions.map((t) => t.seq)).toEqual([3, 2])
    d.transactions.push(...p.transactions)
    expect(planImport(d, rows).summary).toMatchObject({ new: 0, duplicates: 2 })
  })

  it('forslag: udbetaling inden for 5 %, indbetaling inden for 1 kr.', () => {
    const out = suggestions(data(), { date: '2030-12-02', amount: -305, text: 'UKENDT' })
    expect(out.map((s) => s.kind === 'post' && s.postId)).toContain('indbo')
    expect(out.length).toBeLessThanOrEqual(3)
    const inn = suggestions(data(), { date: '2030-12-02', amount: 6591, text: 'X' })
    expect(inn[0]).toMatchObject({ kind: 'transferLine', lineId: 'lb' })
  })

  it('token-forslag og beløbsinterval ved konflikt', () => {
    expect(suggestToken('TV2 PLAY 233646878')).toBe('TV2 PLAY')
    expect(suggestToken('ADM.SERVICE FYN A/S,')).toBe('ADM.SERVICE FYN A/S')
    const p = proposeRule(data(), { date: '2030-12-01', amount: -785, text: 'TRYG' }, { kind: 'post', postId: 'el' }, '2030-12-03')
    expect(p.conflictsWith?.id).toBe('r1')
    expect(p.rule.match).toMatchObject({ textContains: ['TRYG'], amountMin: 589, amountMax: 981 })
    // Overlappende tekst ("TRYG" ⊂ "TRYG FORSIKRING") tæller også som konflikt
    expect(proposeRule(data(), { date: '2030-12-01', amount: -880, text: 'TRYG FORSIKRING A/S,' }, { kind: 'post', postId: 'el' }, '2030-12-03').conflictsWith?.id).toBe('r1')
    const q = proposeRule(data(), { date: '2030-12-01', amount: -50, text: 'NY BUTIK 123456' }, { kind: 'post', postId: 'el' }, '2030-12-03')
    expect(q.conflictsWith).toBeUndefined()
    expect(q.rule.match).toEqual({ textContains: ['NY BUTIK'], direction: 'out' })
  })

  it('flere regler med samme mål tæller som én', () => {
    const d = data()
    d.rules.push({ id: 'dup', match: { textContains: ['TRYG A/S'], direction: 'out' }, target: { kind: 'post', postId: 'indbo' }, source: 'learned' })
    expect(categorize(d, { date: '2030-12-01', amount: -311.79, text: 'TRYG A/S' }).allocations[0]).toMatchObject({ postId: 'indbo' })
  })

  it('"Husk" erstatter tidligere lærte regler med samme tekst – nyeste valg vinder', () => {
    let d = data()
    d.transactions.push({ id: 'tx', date: '2030-12-01', amount: -880.81, text: 'ADM A/S,', balance: 1, source: 'nordea-csv', seq: 1, allocations: [], status: 'needs-review' })
    const tx = { date: '2030-12-01', amount: -880.81, text: 'ADM A/S,' }
    const pick = (postId: string) => {
      const rule = proposeRule(d, tx, { kind: 'post', postId }, '2030-12-03').rule
      d = allocateTransaction(d, 'tx', [{ kind: 'post', postId, amount: -880.81, month: '2030-12' }], rule)
    }
    pick('indbo'); pick('el'); pick('indbo'); pick('el')
    const learned = d.rules.filter((r) => r.source === 'learned')
    expect(learned).toHaveLength(1)
    expect(learned[0].target).toEqual({ kind: 'post', postId: 'el' })
    expect(categorize(d, tx).allocations[0]).toMatchObject({ postId: 'el' })
    // Regler fra start røres ikke
    expect(d.rules.filter((r) => r.source === 'seed')).toHaveLength(6)
  })

  it('udgående postering foreslår åben udbetaling med samme beløb', () => {
    const d = data()
    d.corrections.push({ id: 'u1', personId: 'b', month: '2031-01', amount: -688, reason: 'Udligning af 2030', settled: false, createdAt: '2030-12-01' })
    expect(suggestions(d, { date: '2031-01-05', amount: -688, text: 'Til Bo' })[0]).toMatchObject({ kind: 'correction', correctionId: 'u1' })
    expect(suggestions(d, { date: '2031-01-05', amount: 688, text: 'Fra Bo' }).some((s) => s.kind === 'correction')).toBe(false)
  })

  it('regel med godkendelse: forslag udfyldes, men posteringen lander i indbakken', () => {
    const d = data()
    d.rules.push({ id: 'elr', match: { textContains: ['ADM'], direction: 'out', amountMax: 1499 }, target: { kind: 'split', parts: [{ postId: 'ladeboks', amount: 139 }], remainderPostId: 'el' }, source: 'manual', confirm: true, hint: 'Tilføj El til bil' })
    const c = categorize(d, { date: '2030-12-01', amount: -880.81, text: 'ADM A/S,' })
    expect(c.status).toBe('needs-review')
    expect(c.allocations).toEqual([
      { kind: 'post', postId: 'ladeboks', amount: -139, month: '2030-12' },
      { kind: 'post', postId: 'el', amount: -741.81, month: '2030-12' },
    ])
    expect(planImport(d, [{ date: '2030-12-01', amount: -880.81, text: 'ADM A/S,', balance: 1 }], 'i').summary).toMatchObject({ needsReview: 1, autoCategorized: 0 })
  })
})
