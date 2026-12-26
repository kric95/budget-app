import { z } from 'zod'
import type { BudgetData } from './types'

const month = z.string()
const isoDate = z.string()

const settings = z.object({
  householdName: z.string(),
  persons: z.array(z.object({ id: z.string(), name: z.string() })),
  openingBalance: z.object({ month, amount: z.number() }),
  importStartDate: isoDate,
  transferCutoffDay: z.number(),
  minBalanceWarning: z.number(),
  exactToleranceKr: z.number(),
})

const category = z.object({ id: z.string(), name: z.string(), color: z.string(), order: z.number() })

const schedule = z.discriminatedUnion('type', [
  z.object({ type: z.literal('monthly') }),
  z.object({ type: z.literal('months'), months: z.array(z.number()) }),
])

const post = z.object({
  id: z.string(),
  name: z.string(),
  categoryId: z.string(),
  poolId: z.string(),
  schedule,
  amounts: z.array(z.object({ from: month, monthly: z.number(), note: z.string().optional() })),
  flagMode: z.enum(['exact', 'tolerance', 'none']),
  tolerancePct: z.number().optional(),
  archived: z.boolean(),
  order: z.number(),
  note: z.string().optional(),
  runningFrom: month.optional(),
  chargesFrom: month.optional(),
})

const pool = z.object({
  id: z.string(),
  name: z.string(),
  defaultLines: z.record(z.string(), z.string()),
  anchors: z.array(
    z.object({
      from: month,
      amounts: z.record(z.string(), z.number()),
      changeShares: z.record(z.string(), z.number()),
      roundPersonId: z.string(),
      note: z.string().optional(),
    }),
  ),
})

const transferLine = z.object({
  id: z.string(),
  personId: z.string(),
  name: z.string(),
  bankAmounts: z.array(z.object({ from: month, amount: z.number(), note: z.string().optional() })),
  order: z.number(),
})

const allocation = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('post'), postId: z.string(), amount: z.number(), month }),
  z.object({ kind: z.literal('transferLine'), lineId: z.string(), amount: z.number(), month }),
  z.object({ kind: z.literal('correction'), correctionId: z.string(), amount: z.number(), month }),
  z.object({ kind: z.literal('ignore'), amount: z.number(), month, note: z.string().optional() }),
])

const transaction = z.object({
  id: z.string(),
  date: isoDate,
  amount: z.number(),
  text: z.string(),
  balance: z.number().nullable(),
  source: z.enum(['excel', 'nordea-csv', 'manual']),
  seq: z.number(),
  importId: z.string().optional(),
  allocations: z.array(allocation),
  status: z.enum(['auto', 'confirmed', 'needs-review']),
  note: z.string().optional(),
})

const correction = z.object({
  id: z.string(),
  personId: z.string(),
  month,
  amount: z.number(),
  reason: z.string(),
  settled: z.boolean(),
  createdAt: isoDate,
  appliesTo: month.optional(),
})

const ruleTarget = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('post'), postId: z.string() }),
  z.object({ kind: z.literal('transferLine'), lineId: z.string() }),
  z.object({
    kind: z.literal('split'),
    parts: z.array(z.object({ postId: z.string(), amount: z.number() })),
    remainderPostId: z.string(),
  }),
  z.object({ kind: z.literal('ignore') }),
])

const rule = z.object({
  id: z.string(),
  match: z.object({
    textContains: z.array(z.string()),
    direction: z.enum(['in', 'out']),
    amountMin: z.number().optional(),
    amountMax: z.number().optional(),
  }),
  target: ruleTarget,
  source: z.enum(['seed', 'learned', 'manual']),
  createdAt: isoDate.optional(),
  confirm: z.boolean().optional(),
  hint: z.string().optional(),
})

const importLogEntry = z.object({
  id: z.string(),
  importedAt: z.string(),
  fileName: z.string(),
  rows: z.number(),
  new: z.number(),
  duplicates: z.number(),
  skipped: z.number(),
  autoCategorized: z.number(),
  needsReview: z.number(),
  firstDate: isoDate.nullable(),
  lastDate: isoDate.nullable(),
})

export const budgetDataSchema = z.object({
  schemaVersion: z.literal(1),
  settings,
  categories: z.array(category),
  posts: z.array(post),
  pools: z.array(pool),
  transferLines: z.array(transferLine),
  transactions: z.array(transaction),
  corrections: z.array(correction),
  rules: z.array(rule),
  dismissedFlags: z.array(z.string()),
  importLog: z.array(importLogEntry),
})

export type ParseResult = { ok: true; data: BudgetData } | { ok: false; issues: string[] }

/** Validerer et ukendt JSON-dokument som BudgetData. */
export function parseBudgetData(json: unknown): ParseResult {
  const r = budgetDataSchema.safeParse(json)
  if (r.success) return { ok: true, data: r.data satisfies BudgetData }
  return {
    ok: false,
    issues: r.error.issues.map((i) => `${i.path.join('.') || '(rod)'}: ${i.message}`),
  }
}
