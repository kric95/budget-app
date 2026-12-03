// Syntetiske testdata – ingen rigtige tal.
import type { BudgetData, Month, Pool, Post, Schedule, TransferLine } from '../../types'

export function makeData(partial: Partial<BudgetData> = {}): BudgetData {
  return {
    schemaVersion: 1,
    settings: {
      householdName: 'Test',
      persons: [
        { id: 'a', name: 'Anna' },
        { id: 'b', name: 'Bo' },
      ],
      openingBalance: { month: '2030-01', amount: 1000 },
      importStartDate: '2030-11-01',
      transferCutoffDay: 25,
      minBalanceWarning: 500,
      exactToleranceKr: 1,
    },
    categories: [{ id: 'cat', name: 'Kategori', color: '#000000', order: 1 }],
    posts: [],
    pools: [],
    transferLines: [],
    transactions: [],
    corrections: [],
    rules: [],
    dismissedFlags: [],
    importLog: [],
    ...partial,
  }
}

export function makePost(
  id: string,
  poolId: string,
  amounts: [Month, number][],
  schedule: Schedule = { type: 'monthly' },
): Post {
  return {
    id,
    name: id.toUpperCase(),
    categoryId: 'cat',
    poolId,
    schedule,
    amounts: amounts.map(([from, monthly]) => ({ from, monthly })),
    flagMode: 'exact',
    archived: false,
    order: 1,
  }
}

export function makeLine(id: string, personId: string, bank: [Month, number][] = []): TransferLine {
  return { id, personId, name: id, bankAmounts: bank.map(([from, amount]) => ({ from, amount })), order: 1 }
}

/** Pulje "p" med linjerne la (person a) og lb (person b). */
export function makePool(anchors: Pool['anchors']): Pool {
  return { id: 'p', name: 'Pulje', defaultLines: { a: 'la', b: 'lb' }, anchors }
}
