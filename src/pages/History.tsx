import { useMemo } from 'react'
import { ArrowLeftRight, Handshake, History as HistoryIcon, Landmark, Upload, Wallet, type LucideIcon } from 'lucide-react'
import { useData } from '../state/DataContext'
import { buildHistory, type HistoryType } from '../engine/history'
import { formatMonth } from '../engine/months'
import { Card, EmptyState } from '../ui'

const ICON: Record<HistoryType, LucideIcon> = { budget: Wallet, anchor: Handshake, bank: Landmark, correction: ArrowLeftRight, import: Upload }
const KIND: Record<HistoryType, string> = { budget: 'Budget', anchor: 'Aftale', bank: 'Sat op i banken', correction: 'Udligning', import: 'Import' }

export default function History() {
  const { data } = useData()
  const groups = useMemo(() => {
    const out: { month: string; items: ReturnType<typeof buildHistory> }[] = []
    for (const e of buildHistory(data)) {
      const g = out.find((x) => x.month === e.month)
      if (g) g.items.push(e)
      else out.push({ month: e.month, items: [e] })
    }
    return out
  }, [data])

  if (groups.length === 0)
    return <Card><EmptyState icon={<HistoryIcon size={22} />} title="Ingen ændringer endnu">Her vises ændringer i budget, aftaler, overførsler og importer.</EmptyState></Card>

  return (
    <div className="stack">
      <p className="small muted">Alle ændringer i budget, aftaler, faste overførsler, udligninger og importer – nyeste først, grupperet efter den måned de gælder fra.</p>
      {groups.map((g) => (
        <Card key={g.month}>
          <div className="card-header"><h2 style={{ fontSize: 16, textTransform: 'capitalize' }}>{formatMonth(g.month)}</h2></div>
          <ul className="history-list">
            {g.items.map((e, i) => {
              const I = ICON[e.type]
              return (
                <li key={i}>
                  <span className={`h-icon h-${e.type}`} title={KIND[e.type]}><I size={16} aria-hidden /></span>
                  <div>
                    <div>{e.title}</div>
                    {e.note && <div className="small muted">{e.note}</div>}
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      ))}
    </div>
  )
}
