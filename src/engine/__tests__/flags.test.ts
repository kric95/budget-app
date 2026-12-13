import { describe, expect, it } from 'vitest'
import { computeFlags, type Flag, type Viewer } from '../flags'
import type { Allocation, BudgetData, Transaction } from '../../types'
import { makeData, makeLine, makePool, makePost } from './helpers'

const ADMIN = { role: 'admin' as const, personId: 'a' }
const TODAY = '2030-12-10'

function base(): BudgetData {
  const q = makePost('q', 'p', [['2030-01', 50]], { type: 'months', months: [3, 6, 9, 12] })
  q.flagMode = 'tolerance'
  q.tolerancePct = 10
  return makeData({
    transferLines: [makeLine('la', 'a', [['2030-01', 100]]), makeLine('lb', 'b', [['2030-01', 50]])],
    posts: [makePost('x', 'p', [['2030-01', 100]]), q],
    pools: [makePool([{ from: '2030-01', amounts: { la: 100, lb: 50 }, changeShares: { a: 0.5, b: 0.5 }, roundPersonId: 'b' }])],
  })
}

let n = 0
function tx(date: string, amount: number, allocations: Allocation[], status: Transaction['status'] = 'auto'): Transaction {
  return { id: `t${++n}`, date, amount, text: 'T', balance: 1000, source: 'nordea-csv', seq: n, allocations, status }
}
const post = (postId: string, amount: number, month: string): Allocation => ({ kind: 'post', postId, amount, month })
const line = (lineId: string, amount: number, month: string): Allocation => ({ kind: 'transferLine', lineId, amount, month })
const flags = (d: BudgetData, today = TODAY, v: Viewer = ADMIN) => computeFlags(d, today, v)
const of = (fs: Flag[], type: Flag['type']) => fs.filter((f) => f.type === type)
const recent = (d: BudgetData, date = '2030-12-09') => {
  d.importLog.push({ id: 'i1', importedAt: `${date}T10:00:00Z`, fileName: 'f.csv', rows: 1, new: 1, duplicates: 0, skipped: 0, autoCategorized: 1, needsReview: 0, firstDate: date, lastDate: date })
  return d
}

describe('flags', () => {
  it('grundtilstand: kun IMPORT_NEEDED', () => {
    expect(flags(base()).map((f) => f.type)).toEqual(['IMPORT_NEEDED'])
  })

  it('1. IMPORT_NEEDED: ingen eller gammel import ja, ny import nej', () => {
    expect(of(flags(recent(base(), '2030-11-20')), 'IMPORT_NEEDED')).toHaveLength(1)
    expect(of(flags(recent(base(), '2030-12-05')), 'IMPORT_NEEDED')).toHaveLength(0)
  })

  it('2. INBOX tæller posteringer uden kategori', () => {
    const d = base()
    d.transactions.push(tx('2030-12-01', -5, [], 'needs-review'), tx('2030-12-02', -6, [], 'needs-review'))
    expect(of(flags(d), 'INBOX')[0].title).toBe('2 posteringer mangler kategori')
    expect(of(flags(base()), 'INBOX')).toHaveLength(0)
  })

  it('3. AMOUNT_CHANGED: exact over 1 kr. ja, under nej', () => {
    const d = base()
    d.transactions.push(tx('2030-12-02', -110, [post('x', -110, '2030-12')]))
    const f = of(flags(d), 'AMOUNT_CHANGED')
    expect(f).toHaveLength(1)
    expect(f[0].title).toBe('X trak 110 kr. – budget 100 kr.')
    expect(f[0].body).toContain("Annas overførsel 'la'")
    expect(f[0].primary?.action).toEqual({ kind: 'changeWizard', postId: 'x', newMonthly: 11000, from: '2030-12' })
    const ok = base()
    ok.transactions.push(tx('2030-12-02', -100.5, [post('x', -100.5, '2030-12')]))
    expect(of(flags(ok), 'AMOUNT_CHANGED')).toHaveLength(0)
  })

  it('3b. AMOUNT_CHANGED med tolerance og kvartalsvis (ny pr. md. = træk / 3)', () => {
    const d = base()
    d.transactions.push(tx('2030-12-02', -180, [post('q', -180, '2030-12')]))
    expect(of(flags(d), 'AMOUNT_CHANGED')[0].primary?.action).toMatchObject({ newMonthly: 6000 })
    const ok = base()
    ok.transactions.push(tx('2030-12-02', -160, [post('q', -160, '2030-12')]))
    expect(of(flags(ok), 'AMOUNT_CHANGED')).toHaveLength(0)
  })

  it('4. UNEXPECTED_CHARGE: træk i ikke-trækmåned foreslår nærmeste', () => {
    const d = base()
    d.transactions.push(tx('2030-11-25', -150, [post('q', -150, '2030-11')]))
    const f = of(flags(d), 'UNEXPECTED_CHARGE')
    expect(f[0].primary?.action).toEqual({ kind: 'moveAllocations', postId: 'q', from: '2030-11', to: '2030-12' })
    expect(of(flags(d), 'AMOUNT_CHANGED')).toHaveLength(0)
    const ok = base()
    ok.transactions.push(tx('2030-12-01', -150, [post('q', -150, '2030-12')]))
    expect(of(flags(ok), 'UNEXPECTED_CHARGE')).toHaveLength(0)
  })

  it('5. MISSING_CHARGE: kun når importen dækker forventet dato + 3 dage', () => {
    const d = base()
    d.transactions.push(tx('2030-11-05', -100, [post('x', -100, '2030-11')]), tx('2030-12-09', -1, [{ kind: 'ignore', amount: -1, month: '2030-12' }]))
    expect(of(flags(d), 'MISSING_CHARGE').map((f) => f.key)).toEqual(['MISSING_CHARGE:x:2030-12'])
    const early = base()
    early.transactions.push(tx('2030-11-05', -100, [post('x', -100, '2030-11')]), tx('2030-12-06', -1, [{ kind: 'ignore', amount: -1, month: '2030-12' }]))
    expect(of(flags(early), 'MISSING_CHARGE')).toHaveLength(0)
    // Forventet dato før første importerede postering → vurderes ikke
    const late = base()
    late.transactions.push(tx('2030-12-06', -1, [{ kind: 'ignore', amount: -1, month: '2030-12' }]), tx('2031-01-05', -100, [post('x', -100, '2031-01')]), tx('2031-01-09', -1, [{ kind: 'ignore', amount: -1, month: '2031-01' }]))
    expect(of(flags(late, '2031-01-10'), 'MISSING_CHARGE')).toHaveLength(0)
  })

  it('6. TRANSFER_SETUP_MISMATCH: egen vs. andens tekst, og ingen ved lighed', () => {
    const d = base()
    d.transferLines[1].bankAmounts = [{ from: '2030-01', amount: 40 }]
    d.transferLines[0].bankAmounts = [{ from: '2030-01', amount: 100 }, { from: '2031-01', amount: 90 }]
    const f = of(flags(d), 'TRANSFER_SETUP_MISMATCH')
    expect(f.map((x) => x.title).sort()).toEqual([
      "Bo skal rette 'lb' til 50 kr. fra december",
      "Ret din overførsel 'la' til 100 kr. fra januar 2031",
    ])
    expect(f.find((x) => x.personId === 'b')?.primary?.action).toEqual({ kind: 'bankUpdate', lineId: 'lb', amount: 5000, from: '2030-12' })
    expect(of(flags(base()), 'TRANSFER_SETUP_MISMATCH')).toHaveLength(0)
  })

  it('7. TRANSFER_RECEIVED_DIFFERS', () => {
    const d = base()
    d.transactions.push(tx('2030-12-01', 45, [line('lb', 45, '2030-12')]))
    expect(of(flags(d), 'TRANSFER_RECEIVED_DIFFERS')[0].primary?.action).toEqual({ kind: 'bankUpdate', lineId: 'lb', amount: 4500, from: '2030-12' })
    const ok = base()
    ok.transactions.push(tx('2030-12-01', 50, [line('lb', 50, '2030-12')]))
    expect(of(flags(ok), 'TRANSFER_RECEIVED_DIFFERS')).toHaveLength(0)
  })

  it('8. TRANSFER_MISSING: efter den 5. og når importen dækker', () => {
    const d = base()
    d.transactions.push(tx('2030-12-09', 50, [line('lb', 50, '2030-12')]))
    expect(of(flags(d), 'TRANSFER_MISSING').map((f) => f.key)).toEqual(['TRANSFER_MISSING:la:2030-12'])
    expect(of(flags(d, '2030-12-04'), 'TRANSFER_MISSING')).toHaveLength(0)
  })

  it('9. CORRECTION_DUE: uafregnet senest næste måned', () => {
    const d = base()
    d.corrections.push(
      { id: 'c1', personId: 'b', month: '2031-01', amount: -300, reason: 'Udligning', settled: false, createdAt: '2030-12-01' },
      { id: 'c2', personId: 'b', month: '2031-02', amount: 100, reason: 'Senere', settled: false, createdAt: '2030-12-01' },
      { id: 'c3', personId: 'b', month: '2030-12', amount: 100, reason: 'Afregnet', settled: true, createdAt: '2030-12-01' },
    )
    const f = of(flags(d), 'CORRECTION_DUE')
    expect(f.map((x) => x.title)).toEqual(['Udbetal 300 kr. til Bo fra budgetkontoen i januar 2031'])
    expect(f[0].primary?.label).toBe('Markér som udbetalt')
    // Ida-visning: du-form
    expect(flags(d, TODAY, { role: 'viewer', personId: 'b' }).map((x) => x.title)).toEqual(['Du får 300 kr. udbetalt fra budgetkontoen i januar 2031'])
  })

  it('11. POOL_CONTROL', () => {
    const d = base()
    d.pools[0].anchors[0].amounts.lb = 0
    expect(of(flags(d), 'POOL_CONTROL')[0]).toMatchObject({ severity: 'error' })
    expect(of(flags(base()), 'POOL_CONTROL')).toHaveLength(0)
  })

  it('12. OVER_BUDGET: mere end 10 % og 100 kr. over til dato', () => {
    const d = base()
    d.transactions.push(tx('2030-12-02', -1500, [post('x', -1500, '2030-11')]))
    expect(of(flags(d), 'OVER_BUDGET')).toHaveLength(1)
    const ok = base()
    ok.transactions.push(tx('2030-12-02', -150, [post('x', -150, '2030-11')]))
    expect(of(flags(ok), 'OVER_BUDGET')).toHaveLength(0)
    expect(of(flags(d, '2030-02-10'), 'OVER_BUDGET')).toHaveLength(0)
  })

  it('afviste flag skjules, og sortering er error → action → warning → info', () => {
    const d = base()
    d.transactions.push(tx('2030-12-01', -5, [], 'needs-review'))
    d.pools[0].anchors[0].amounts.lb = 0
    // Ødelagt aftale → også "ret overførsel" (lb skal nu være 0)
    expect(flags(d).map((f) => f.type)).toEqual(['POOL_CONTROL', 'INBOX', 'TRANSFER_SETUP_MISMATCH', 'IMPORT_NEEDED'])
    d.dismissedFlags.push('IMPORT_NEEDED:none')
    expect(flags(d).map((f) => f.type)).toEqual(['POOL_CONTROL', 'INBOX', 'TRANSFER_SETUP_MISMATCH'])
  })

  it('Ida-visning: kun egne overførsels-flag, du-form, uden knapper', () => {
    const d = base()
    d.transferLines[1].bankAmounts = [{ from: '2030-01', amount: 40 }]
    d.transactions.push(tx('2030-12-01', -5, [], 'needs-review'))
    const f = flags(d, TODAY, { role: 'viewer', personId: 'b' })
    expect(f).toHaveLength(1)
    expect(f[0].title).toBe("Din overførsel 'lb' skal være 50 kr. fra december")
    expect(f[0].primary).toBeUndefined()
    expect(flags(d, TODAY, { role: 'viewer', personId: 'a' })).toHaveLength(0)
  })

  it('EARLY_CHARGE: to træk i november, intet i december → flyt det sidste', () => {
    const d = base()
    d.transactions.push(tx('2030-11-02', -100, [post('x', -100, '2030-11')]), tx('2030-11-30', -100, [post('x', -100, '2030-11')]))
    const f = of(flags(d), 'EARLY_CHARGE')
    expect(f).toHaveLength(1)
    expect(f[0].primary?.action).toMatchObject({ kind: 'moveTxAllocation', index: 0, to: '2030-12' })
    // Er december allerede trukket, er det ikke "før tid"
    d.transactions.push(tx('2030-12-01', -100, [post('x', -100, '2030-12')]))
    expect(of(flags(d), 'EARLY_CHARGE')).toHaveLength(0)
  })
})
