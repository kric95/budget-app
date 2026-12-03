import { useState } from 'react'
import type { BudgetData, Rule, RuleTarget, Transaction } from '../types'
import { suggestToken } from '../engine/matching'
import { newId } from '../engine/ids'
import { Button, Modal, MoneyField, TextField } from '../ui'
import { allocationLabel } from './AllocationChip'

/** Mål ud fra posteringens nuværende kategori. */
export function targetFromTransaction(tx: Transaction): RuleTarget | null {
  const a = tx.allocations
  if (a.length === 0) return null
  if (a.length === 1) {
    const x = a[0]
    if (x.kind === 'post') return { kind: 'post', postId: x.postId }
    if (x.kind === 'transferLine') return { kind: 'transferLine', lineId: x.lineId }
    if (x.kind === 'ignore') return { kind: 'ignore' }
    return null
  }
  if (!a.every((x) => x.kind === 'post')) return null
  const posts = a as Extract<(typeof a)[number], { kind: 'post' }>[]
  const largest = posts.reduce((m, x) => (Math.abs(x.amount) > Math.abs(m.amount) ? x : m))
  return {
    kind: 'split',
    parts: posts.filter((x) => x !== largest).map((x) => ({ postId: x.postId, amount: Math.abs(x.amount) })),
    remainderPostId: largest.postId,
  }
}

export function RuleDialog({ data, tx, today, onClose, onSave }: {
  data: BudgetData
  tx: Transaction
  today: string
  onClose: () => void
  onSave: (rule: Rule) => void
}) {
  const target = targetFromTransaction(tx)
  const [token, setToken] = useState(suggestToken(tx.text))
  const [min, setMin] = useState<number | null>(null)
  const [max, setMax] = useState<number | null>(null)
  const targetText = target
    ? target.kind === 'split'
      ? `Del op: ${target.parts.length} faste dele + resten til ${data.posts.find((p) => p.id === target.remainderPostId)?.name}`
      : allocationLabel(data, tx.allocations[0]).label
    : null

  const save = () => {
    if (!target || !token.trim()) return
    const match: Rule['match'] = { textContains: [token.trim()], direction: tx.amount < 0 ? 'out' : 'in' }
    if (min !== null) match.amountMin = min
    if (max !== null) match.amountMax = max
    onSave({ id: newId('r'), match, target, source: 'manual', createdAt: today })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Opret regel ud fra denne"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annullér</Button>
          <Button variant="primary" onClick={save} disabled={!target || !token.trim()}>Gem regel</Button>
        </>
      }
    >
      {!target ? (
        <p className="muted">Giv først posteringen en kategori – reglen bruger den som mål.</p>
      ) : (
        <div className="stack">
          <TextField label="Teksten skal indeholde" value={token} onChange={setToken} spellCheck={false} hint={`${tx.amount < 0 ? 'Udbetalinger' : 'Indbetalinger'} hvor teksten indeholder dette`} />
          <div className="two-col">
            <MoneyField label="Beløb fra (valgfrit)" value={min} onChange={setMin} />
            <MoneyField label="Beløb til (valgfrit)" value={max} onChange={setMax} />
          </div>
          <div className="alert alert-info">Placeres som: <strong>{targetText}</strong></div>
        </div>
      )}
    </Modal>
  )
}
