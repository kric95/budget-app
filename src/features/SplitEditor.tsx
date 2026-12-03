import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { Allocation, BudgetData, Month, RuleTarget } from '../types'
import { formatOre, fromOre, toOre } from '../engine/money'
import { Button, Checkbox, Combobox, Modal, MoneyField } from '../ui'
import { postOptions } from './postOptions'

interface Props {
  open: boolean
  onClose: () => void
  data: BudgetData
  amount: number
  month: Month
  /** Startforslag, fx fra en eksisterende split-regel. */
  initial?: { parts: { postId: string; amount: number }[]; remainderPostId: string }
  onSave: (allocations: Allocation[], template: RuleTarget | null) => void
}

/** Del en postering op på flere udgifter: faste dele + "resten". */
export function SplitEditor({ open, onClose, data, amount, month, initial, onSave }: Props) {
  const sign = amount < 0 ? -1 : 1
  const [parts, setParts] = useState<{ postId: string | null; amount: number | null }[]>(
    initial?.parts.map((p) => ({ postId: p.postId, amount: Math.abs(p.amount) })) ?? [{ postId: null, amount: null }],
  )
  const [rest, setRest] = useState<string | null>(initial?.remainderPostId ?? null)
  const [template, setTemplate] = useState(false)
  const options = useMemo(() => postOptions(data), [data])

  const totalOre = toOre(Math.abs(amount))
  const partsOre = parts.reduce((s, p) => s + toOre(p.amount ?? 0), 0)
  const restOre = totalOre - partsOre
  const complete = parts.every((p) => p.postId && p.amount !== null && p.amount > 0) && rest !== null
  const valid = complete && restOre >= 0

  const save = () => {
    if (!valid) return
    const allocs: Allocation[] = parts.map((p) => ({ kind: 'post', postId: p.postId!, amount: fromOre(sign * toOre(p.amount!)), month }))
    if (restOre > 0) allocs.push({ kind: 'post', postId: rest!, amount: fromOre(sign * restOre), month })
    onSave(
      allocs,
      template ? { kind: 'split', parts: parts.map((p) => ({ postId: p.postId!, amount: p.amount! })), remainderPostId: rest! } : null,
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Del ${formatOre(totalOre)} op`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annullér</Button>
          <Button variant="primary" onClick={save} disabled={!valid}>Gem opdeling</Button>
        </>
      }
    >
      <div className="stack">
        {parts.map((p, i) => (
          <div key={i} className="split-row">
            <Combobox label={`Udgift ${i + 1}`} options={options} value={p.postId} onChange={(v) => setParts((xs) => xs.map((x, j) => (j === i ? { ...x, postId: v } : x)))} placeholder="Vælg udgift…" />
            <MoneyField label="Beløb" value={p.amount} onChange={(v) => setParts((xs) => xs.map((x, j) => (j === i ? { ...x, amount: v } : x)))} />
            <button className="btn btn-ghost icon-btn" aria-label="Fjern række" onClick={() => setParts((xs) => xs.filter((_, j) => j !== i))} disabled={parts.length === 1}>
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <div>
          <Button size="sm" variant="ghost" icon={<Plus size={16} />} onClick={() => setParts((xs) => [...xs, { postId: null, amount: null }])}>
            Tilføj række
          </Button>
        </div>
        <div className="split-row rest">
          <Combobox label="Resten →" options={options} value={rest} onChange={setRest} placeholder="Vælg udgift…" />
          <div className="field">
            <span className="field-label">Beløb</span>
            <div className="input num rest-amount">{formatOre(Math.max(restOre, 0))}</div>
          </div>
          <span />
        </div>
        <div role="status" className={restOre < 0 ? 'alert alert-error' : complete ? 'alert alert-ok' : 'alert alert-info'}>
          {restOre < 0 ? `Delene er ${formatOre(-restOre)} for store` : complete ? 'OK – beløbet går op' : 'Vælg udgifter og beløb'}
        </div>
        <Checkbox checked={template} onChange={setTemplate}>
          Gem som skabelon (bruges automatisk næste gang)
        </Checkbox>
      </div>
    </Modal>
  )
}
