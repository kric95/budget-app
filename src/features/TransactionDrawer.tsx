import { useState } from 'react'
import { Pencil, Sparkles, XCircle } from 'lucide-react'
import type { Transaction } from '../types'
import { useData } from '../state/DataContext'
import { useToday } from '../state/useDerived'
import { addRule, allocateTransaction, clearAllocation, setAllocationMonth, setTransactionNote } from '../state/actions'
import { formatKr } from '../engine/money'
import { formatDate } from '../engine/months'
import { Amount, Badge, Button, Drawer, MonthPicker, TextField, useToast } from '../ui'
import { AllocationChip } from './AllocationChip'
import { CategorizePanel } from './CategorizePanel'
import { RuleDialog } from './RuleDialog'

const STATUS: Record<Transaction['status'], string> = {
  auto: 'Automatisk kategoriseret',
  confirmed: 'Bekræftet',
  'needs-review': 'Mangler kategori',
}

export function TransactionDrawer({ txId, onClose }: { txId: string | null; onClose: () => void }) {
  const { data, dispatch, canEdit } = useData()
  const today = useToday()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [ruleOpen, setRuleOpen] = useState(false)
  const tx = data.transactions.find((t) => t.id === txId) ?? null
  const [noteDraft, setNoteDraft] = useState<string | null>(null)
  const close = () => { setEditing(false); setNoteDraft(null); onClose() }
  if (!tx) return null
  const imp = data.importLog.find((i) => i.id === tx.importId)
  const showEditor = editing || tx.allocations.length === 0

  return (
    <Drawer open onClose={close} title={tx.text}>
      <div className="stack">
        <div>
          <Amount kr={tx.amount} className="inbox-amount" colored />
          <div className="small muted">
            {formatDate(tx.date, true)}
            {tx.balance !== null && ` · saldo efter ${formatKr(tx.balance)}`}
          </div>
          <div className="row small" style={{ marginTop: 8, gap: 6 }}>
            {tx.source === 'excel' ? <Badge tone="neutral">Fra Excel</Badge> : tx.source === 'manual' ? <Badge tone="neutral">Manuel</Badge> : <Badge tone="neutral">Nordea{imp ? ` · ${imp.fileName}` : ''}</Badge>}
            <span className="muted">{STATUS[tx.status]}</span>
          </div>
        </div>

        <section className="stack-sm">
          <h3>Note</h3>
          {canEdit && noteDraft !== null ? (
            <div className="stack-sm">
              <TextField label="Hvad dækker posteringen over?" value={noteDraft} onChange={setNoteDraft} autoFocus
                placeholder="fx Tilbagebetaling af for meget betalt forsikring på den gamle bil" />
              <div className="row">
                <Button size="sm" variant="primary" onClick={() => {
                  dispatch({ message: `Note: ${tx.text}`, apply: (d) => setTransactionNote(d, tx.id, noteDraft) })
                  setNoteDraft(null)
                  toast(noteDraft.trim() ? 'Noten er gemt' : 'Noten er fjernet')
                }}>Gem note</Button>
                <Button size="sm" variant="ghost" onClick={() => setNoteDraft(null)}>Annullér</Button>
              </div>
            </div>
          ) : (
            <div className="row" style={{ justifyContent: 'space-between' }}>
              {tx.note ? <p className="note-text">{tx.note}</p> : <p className="muted small">Ingen note.</p>}
              {canEdit && <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => setNoteDraft(tx.note ?? '')}>{tx.note ? 'Ret note' : 'Tilføj note'}</Button>}
            </div>
          )}
        </section>

        <section className="stack-sm">
          <h3>Kategori</h3>
          {tx.allocations.length === 0 ? (
            <p className="muted small">Ingen kategori endnu.</p>
          ) : (
            <ul className="plain-list">
              {tx.allocations.map((a, i) => (
                <li key={i} className="alloc-row">
                  <AllocationChip data={data} allocation={a} />
                  <Amount kr={a.amount} className="num" />
                  {canEdit ? (
                    <MonthPicker
                      value={a.month}
                      onChange={(m) => dispatch({ message: `Kategori: ${tx.text} tæller i ${m}`, apply: (d) => setAllocationMonth(d, tx.id, i, m) })}
                    />
                  ) : (
                    <span className="small muted">{a.month}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {canEdit && (
          <>
            {showEditor ? (
              <section className="stack-sm">
                {tx.allocations.length > 0 && <h3>Ny kategori</h3>}
                <CategorizePanel
                  data={data}
                  tx={tx}
                  today={today}
                  onDone={(r) => {
                    dispatch({ message: `Kategori: ${tx.text} → ${r.label}`, apply: (d) => allocateTransaction(d, tx.id, r.allocations, r.rule, r.txNote) })
                    setEditing(false)
                    toast(r.note ?? `Gemt: ${r.label}`)
                  }}
                />
                {editing && <div><Button variant="ghost" size="sm" onClick={() => setEditing(false)}>Annullér</Button></div>}
              </section>
            ) : (
              <div className="row">
                <Button icon={<Pencil size={16} />} onClick={() => setEditing(true)}>Ændr kategori</Button>
                <Button icon={<Sparkles size={16} />} onClick={() => setRuleOpen(true)}>Opret regel ud fra denne</Button>
                <Button
                  variant="ghost"
                  icon={<XCircle size={16} />}
                  onClick={() => dispatch({ message: `Kategori fjernet: ${tx.text}`, apply: (d) => clearAllocation(d, tx.id) })}
                >
                  Fjern kategori
                </Button>
              </div>
            )}
          </>
        )}
      </div>
      {ruleOpen && (
        <RuleDialog
          data={data}
          tx={tx}
          today={today}
          onClose={() => setRuleOpen(false)}
          onSave={(rule) => {
            dispatch({ message: `Regel: "${rule.match.textContains[0]}"`, apply: (d) => addRule(d, rule) })
            setRuleOpen(false)
            toast('Reglen er gemt og bruges ved næste import')
          }}
        />
      )}
    </Drawer>
  )
}
