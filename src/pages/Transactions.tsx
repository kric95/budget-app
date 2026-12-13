import { useMemo, useState } from 'react'
import { Receipt, Search, StickyNote } from 'lucide-react'
import type { Transaction } from '../types'
import { useData } from '../state/DataContext'
import { useSelectedMonth } from '../state/useDerived'
import { formatDate, formatMonthShort, monthOf } from '../engine/months'
import { Amount, Badge, Card, EmptyState, Table } from '../ui'
import { AllocationChips } from '../features/AllocationChip'
import { TransactionDrawer } from '../features/TransactionDrawer'

type StatusFilter = 'all' | 'needs-review' | 'auto' | 'confirmed'
const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'Alle' },
  { key: 'needs-review', label: 'Mangler kategori' },
  { key: 'auto', label: 'Auto' },
  { key: 'confirmed', label: 'Bekræftet' },
]

export default function Transactions() {
  const { data } = useData()
  const { month } = useSelectedMonth()
  const [status, setStatus] = useState<StatusFilter>('all')
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const postCat = new Map(data.posts.map((p) => [p.id, p.categoryId]))
    return data.transactions
      .filter((t) => monthOf(t.date) === month || t.allocations.some((a) => a.month === month))
      .filter((t) => status === 'all' || t.status === status)
      .filter((t) => !category || t.allocations.some((a) => a.kind === 'post' && postCat.get(a.postId) === category))
      .filter((t) => !q || t.text.toLowerCase().includes(q) || (t.note ?? '').toLowerCase().includes(q) || String(Math.abs(t.amount)).includes(q))
      .sort((a, b) => (a.date === b.date ? b.seq - a.seq : a.date < b.date ? 1 : -1))
  }, [data, month, status, category, query])

  const monthCell = (t: Transaction) => {
    const ms = [...new Set(t.allocations.map((a) => a.month))].filter((m) => m !== monthOf(t.date))
    return ms.length ? <span className="chip chip-info">{ms.map(formatMonthShort).join(', ')}</span> : null
  }

  return (
    <div className="stack">
      <div className="filters">
        <div className="seg" role="group" aria-label="Status">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" className="seg-btn" aria-pressed={status === f.key} onClick={() => setStatus(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
        <select className="input" style={{ width: 'auto' }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Kategori">
          <option value="">Alle kategorier</option>
          {[...data.categories].sort((a, b) => a.order - b.order).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="input-wrap search">
          <Search size={16} className="search-icon" aria-hidden />
          <input className="input" placeholder="Søg i tekst, note eller beløb" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Søg" />
        </div>
      </div>
      <Card>
        <Table
          caption="Posteringer"
          rows={rows}
          rowKey={(t) => t.id}
          onRowClick={(t) => setOpen(t.id)}
          mobileTitle={(t) => (t.note ? <>{t.text}<span className="tx-note"><StickyNote size={12} aria-label="Note" /> {t.note}</span></> : t.text)}
          empty={
            <EmptyState icon={<Receipt size={22} />} title="Ingen posteringer">
              {data.transactions.some((t) => t.source === 'nordea-csv')
                ? 'Ingen posteringer passer til filtrene i denne måned.'
                : 'Ingen posteringer endnu. Importér din første CSV fra Nordea.'}
            </EmptyState>
          }
          columns={[
            { key: 'date', header: 'Dato', render: (t) => formatDate(t.date, true) },
            {
              key: 'text', header: 'Tekst', hideOnMobile: true,
              render: (t) => (
                <span>
                  <span className="row" style={{ gap: 6 }}>{t.text}{t.source === 'excel' && <Badge tone="neutral">Fra Excel</Badge>}{t.source === 'manual' && <Badge tone="neutral">Manuel</Badge>}</span>
                  {t.note && <span className="tx-note" title={t.note}><StickyNote size={12} aria-label="Note" /> {t.note}</span>}
                </span>
              ),
            },
            { key: 'amount', header: 'Beløb', align: 'right', render: (t) => <Amount kr={t.amount} /> },
            { key: 'alloc', header: 'Udgift/Overførsel', render: (t) => <AllocationChips data={data} allocations={t.allocations} /> },
            { key: 'month', header: 'Måned', render: monthCell },
          ]}
        />
      </Card>
      <TransactionDrawer txId={open} onClose={() => setOpen(null)} />
    </div>
  )
}
