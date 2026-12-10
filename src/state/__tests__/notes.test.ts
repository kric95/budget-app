import { describe, expect, it } from 'vitest'
import { allocateTransaction, setTransactionNote } from '../actions'
import { parseBudgetData } from '../../schema'
import { makeData, makePost } from '../../engine/__tests__/helpers'
import type { Transaction } from '../../types'

const tx: Transaction = { id: 't', date: '2030-11-04', amount: 650, text: 'Bilforsikring', balance: 1, source: 'nordea-csv', seq: 1, allocations: [], status: 'needs-review' }

describe('noter på posteringer', () => {
  it('gemmes ved kategorisering og kan rettes/fjernes', () => {
    const old = makePost('gammel', 'p', [['2030-01', 300], ['2030-11', 0]])
    old.archived = true
    let d = makeData({ posts: [old], transactions: [tx] })
    d = allocateTransaction(d, 't', [{ kind: 'post', postId: 'gammel', amount: 650, month: '2030-11' }], undefined, '  For meget betalt på gammel bil  ')
    expect(d.transactions[0]).toMatchObject({ status: 'confirmed', note: 'For meget betalt på gammel bil' })
    // Ny kategori uden note bevarer noten
    d = allocateTransaction(d, 't', [{ kind: 'ignore', amount: 650, month: '2030-11' }])
    expect(d.transactions[0].note).toBe('For meget betalt på gammel bil')
    d = setTransactionNote(d, 't', 'Ny tekst')
    expect(d.transactions[0].note).toBe('Ny tekst')
    d = setTransactionNote(d, 't', '   ')
    expect('note' in d.transactions[0]).toBe(false)
  })

  it('skemaet accepterer noten', () => {
    const d = makeData({ transactions: [{ ...tx, note: 'Hej' }] })
    expect(parseBudgetData(JSON.parse(JSON.stringify(d))).ok).toBe(true)
  })
})
