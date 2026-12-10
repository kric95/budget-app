import { useMemo, useState } from 'react'
import { Inbox as InboxIcon } from 'lucide-react'
import { useData } from '../state/DataContext'
import { useToday } from '../state/useDerived'
import { allocateTransaction } from '../state/actions'
import { navigate } from '../router/hashRouter'
import { formatDate } from '../engine/months'
import { Amount, Button, Card, EmptyState, useToast } from '../ui'
import { CategorizePanel } from '../features/CategorizePanel'

export default function Inbox() {
  const { data, dispatch } = useData()
  const today = useToday()
  const toast = useToast()
  const queue = useMemo(
    () => data.transactions.filter((t) => t.status === 'needs-review').sort((a, b) => (a.date === b.date ? a.seq - b.seq : a.date < b.date ? -1 : 1)),
    [data.transactions],
  )
  const [skipped, setSkipped] = useState<string[]>([])
  const ordered = [...queue.filter((t) => !skipped.includes(t.id)), ...queue.filter((t) => skipped.includes(t.id))]
  const tx = ordered[0]

  if (!tx) {
    return (
      <Card>
        <EmptyState
          icon={<InboxIcon size={22} />}
          title="Indbakken er tom – alle posteringer har en kategori."
          action={<Button variant="primary" onClick={() => navigate('/')}>Til overblikket</Button>}
        />
      </Card>
    )
  }

  return (
    <div className="inbox">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="muted">1 af {queue.length}</span>
        {queue.length > 1 && (
          <Button size="sm" variant="ghost" onClick={() => setSkipped((s) => [...s.filter((x) => x !== tx.id), tx.id])}>
            Spring over
          </Button>
        )}
      </div>
      <Card className="card-pad inbox-card" key={tx.id}>
        <div className="inbox-head">
          <Amount kr={tx.amount} className="inbox-amount" colored />
          <div className="inbox-text">{tx.text}</div>
          <div className="small muted">{formatDate(tx.date, true)}{tx.balance !== null ? ` · saldo efter ${new Intl.NumberFormat('da-DK', { minimumFractionDigits: 2 }).format(tx.balance)}` : ''}</div>
        </div>
        <CategorizePanel
          data={data}
          tx={tx}
          today={today}
          hotkeys
          onDone={(r) => {
            dispatch({
              message: `Kategori: ${tx.text} → ${r.label}${r.rule ? ' (ny regel)' : ''}`,
              apply: (d) => allocateTransaction(d, tx.id, r.allocations, r.rule, r.txNote),
            })
            toast(r.note ?? `"${tx.text}" → ${r.label}${r.rule ? ' · reglen huskes' : ''}`)
          }}
        />
      </Card>
    </div>
  )
}
