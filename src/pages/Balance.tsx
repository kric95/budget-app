import { useMemo } from 'react'
import { LineChart as LineIcon } from 'lucide-react'
import { useData } from '../state/DataContext'
import { useToday } from '../state/useDerived'
import { formatOre, toOre } from '../engine/money'
import { addDays, formatDate } from '../engine/months'
import { Card, CardHeader, EmptyState, InfoTip, StatTile, Table } from '../ui'
import { BalanceChart, BalanceLegend } from '../features/BalanceChart'
import { balanceChartData } from '../features/balanceData'

export default function Balance() {
  const { data } = useData()
  const today = useToday()
  const { rows, fc } = useMemo(() => balanceChartData(data, today, 120), [data, today])
  const warning = data.settings.minBalanceWarning
  const fc90 = useMemo(() => {
    if (!fc) return null
    const end = addDays(fc.start.date, 90)
    const pts = fc.points.filter((p) => p.date <= end)
    return pts.reduce((m, p) => (p.balance < m.balance ? { date: p.date, balance: p.balance } : m), { date: fc.start.date, balance: fc.start.balance })
  }, [fc])
  const upcoming = fc ? fc.points.filter((p) => p.date <= addDays(fc.start.date, 60)) : []
  // Laveste punkt i hele grafen (faktisk eller prognose)
  const lowest = useMemo(() => {
    let best: { date: string; balance: number } | undefined
    for (const r of rows) for (const v of [r.actual, r.forecast]) if (v !== undefined && (!best || v < best.balance)) best = { date: r.date, balance: v }
    return best
  }, [rows])

  if (!fc) {
    return <Card><EmptyState icon={<LineIcon size={22} />} title="Ingen saldo endnu">Importér din første CSV fra Nordea for at se saldoen og en prognose.</EmptyState></Card>
  }

  return (
    <div className="stack">
      <div className="tiles">
        <StatTile label={fc.start.source === 'actual' ? 'Saldo nu' : 'Saldo (beregnet)'} value={formatOre(fc.start.balance)} sub={`pr. ${formatDate(fc.start.date, true)}`} />
        {fc90 && (
          <StatTile label="Laveste saldo næste 3 mdr." value={formatOre(fc90.balance)} sub={`den ${formatDate(fc90.date, true)}`}
            tone={fc90.balance < 0 ? 'danger' : fc90.balance < toOre(warning) ? 'warning' : undefined} />
        )}
        <StatTile label="Advarselsgrænse" value={formatOre(toOre(warning))} sub="Ændres under Indstillinger (kommer)" />
      </div>

      <Card>
        <CardHeader title={<>Saldo<InfoTip text="Fuld linje: saldo fra Nordea. Prikker: beregnet saldo ved månedens udgang ud fra Excel (før CSV-importen). Stiplet: prognose ud fra budget, faste overførsler og hvornår udgifterne plejer at blive trukket." /></>}>
          <BalanceLegend />
        </CardHeader>
        <div className="card-body">
          <BalanceChart rows={rows} warning={warning} today={today} min={lowest} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Kommende bevægelser (60 dage)" />
        <Table
          caption="Kommende bevægelser"
          rows={upcoming}
          rowKey={(p) => `${p.date}-${p.label}-${p.amount}`}
          empty={<p className="card-body muted">Ingen forventede bevægelser de næste 60 dage.</p>}
          columns={[
            { key: 'date', header: 'Dato', render: (p) => formatDate(p.date, true) },
            { key: 'text', header: 'Tekst', render: (p) => p.label },
            { key: 'amount', header: 'Beløb', align: 'right', render: (p) => <span className={p.amount > 0 ? 'amount pos' : 'amount'}>{formatOre(p.amount, { sign: true })}</span> },
            {
              key: 'bal', header: 'Saldo efter', align: 'right',
              render: (p) => (
                <span className="num" style={{ color: p.balance < 0 ? 'var(--danger-text)' : p.balance < toOre(warning) ? 'var(--warning-text)' : undefined, fontWeight: p.balance < toOre(warning) ? 600 : undefined }}>
                  {formatOre(p.balance)}
                </span>
              ),
            },
          ]}
        />
        <p className="small muted" style={{ padding: '12px 20px', borderTop: '1px solid var(--border)' }}>
          Prognosen bygger på budgettet, de faste overførsler og hvornår hver udgift plejede at blive trukket. Er et træk forsinket, forventes det i morgen.
        </p>
      </Card>
    </div>
  )
}

