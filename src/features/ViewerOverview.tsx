import { useMemo } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { useData } from '../state/DataContext'
import { useFlags, useToday } from '../state/useDerived'
import { expectedTransfer } from '../engine/pools'
import { bankAmount, linesOf, openCorrections, openPayouts, transferStatus } from '../engine/transfers'
import { latestCsvDate } from '../engine/balance'
import { formatOre, toOre } from '../engine/money'
import { addDays, addMonths, formatDate, formatMonth, monthName, monthOf, yearOf } from '../engine/months'
import { ActionCard, Card, CardHeader, StatTile, StatusChip, Table, transferStatusLabel } from '../ui'
import { BalanceChart, BalanceLegend } from './BalanceChart'
import { balanceChartData } from './balanceData'

/** Overblik for en person med kun læseadgang (fx Ida) – PLAN.md 10.3 "Ida-overblik". */
export function ViewerOverview() {
  const { data, connection } = useData()
  const today = useToday()
  const flags = useFlags()
  const me = connection.personId
  const myName = data.settings.persons.find((p) => p.id === me)?.name ?? ''
  const cur = monthOf(today)
  const label = (m: string) => (yearOf(m) === yearOf(cur) ? monthName(m) : formatMonth(m))
  const lastCsv = latestCsvDate(data)
  const lines = linesOf(data, me)

  // Kommende ændringer: de næste 3 måneder, hvor "skal være" ændrer sig
  const upcoming = useMemo(() => {
    const out: { name: string; month: string; amount: number; now: number }[] = []
    for (const l of lines) {
      let prev = expectedTransfer(data, l.id, cur)
      for (let i = 1; i <= 3; i++) {
        const m = addMonths(cur, i)
        const e = expectedTransfer(data, l.id, m)
        if (e !== prev) out.push({ name: l.name, month: m, amount: e, now: bankAmount(l, cur) })
        prev = e
      }
    }
    return out.sort((a, b) => (a.month < b.month ? -1 : 1))
  }, [data, lines, cur])

  const extras = [cur, addMonths(cur, 1)].flatMap((m) => {
    const x = openCorrections(data, me, m)
    const p = openPayouts(data, me, m)
    return [
      ...(x ? [`Du skal overføre ${formatOre(x)} ekstra i ${label(m)}.`] : []),
      ...(p ? [`Du får ${formatOre(p)} udbetalt fra budgetkontoen i ${label(m)}.`] : []),
    ]
  })

  const chart = useMemo(() => balanceChartData(data, today, 90, addDays(today, -30)), [data, today])
  const fc = chart.fc
  const low = fc?.points.reduce((m, p) => (p.balance < m.balance ? { date: p.date, balance: p.balance } : m), { date: fc.start.date, balance: fc.start.balance })
  const total = lines.reduce((s, l) => s + expectedTransfer(data, l.id, cur), 0)

  return (
    <div className="stack">
      {flags.length === 0 ? (
        <div className="alert alert-ok" role="status">
          <CheckCircle2 aria-hidden />
          <strong>Alt er i orden – dine overførsler passer til budgettet.</strong>
        </div>
      ) : (
        <section className="stack-sm" aria-labelledby="todo">
          <h2 id="todo" style={{ fontSize: 18 }}>Det skal du være opmærksom på</h2>
          {flags.map((f) => <ActionCard key={f.key} severity={f.severity} title={f.title} body={f.body} />)}
        </section>
      )}

      <Card>
        <CardHeader title={`Dine overførsler i ${monthName(cur)}`}>
          <span className="small muted">I alt <strong className="num">{formatOre(total)}</strong></span>
        </CardHeader>
        <Table
          caption="Dine overførsler"
          rows={lines.map((l) => ({ l, s: transferStatus(data, l, cur, today, lastCsv) }))}
          rowKey={(r) => r.l.id}
          columns={[
            { key: 'name', header: 'Overførsel', render: (r) => r.l.name },
            { key: 'exp', header: 'Skal være', info: 'Skal være', align: 'right', render: (r) => <strong className="num">{formatOre(r.s.expected)}</strong> },
            { key: 'bank', header: 'Sat op i banken', info: 'Sat op i banken', align: 'right', render: (r) => formatOre(r.s.bank) },
            { key: 'st', header: 'Status', render: (r) => { const st = transferStatusLabel(r.s); return <StatusChip tone={st.tone}>{st.label}</StatusChip> } },
          ]}
        />
        <div className="card-body stack-sm" style={{ borderTop: '1px solid var(--border)' }}>
          <h3 style={{ fontSize: 14 }}>Kommende ændringer</h3>
          {upcoming.length === 0 && extras.length === 0 ? (
            <p className="small muted">Ingen ændringer de næste 3 måneder.</p>
          ) : (
            <ul className="plain-list small">
              {upcoming.map((u, i) => (
                <li key={i}>Fra {label(u.month)}: '{u.name}' <strong className="num">{formatOre(u.amount)}</strong> (nu {formatOre(u.now)})</li>
              ))}
              {extras.map((e, i) => <li key={`x${i}`}>{e}</li>)}
            </ul>
          )}
        </div>
      </Card>

      {fc && low && (
        <>
          <div className="tiles">
            <StatTile label={fc.start.source === 'actual' ? 'Saldo nu' : 'Saldo (beregnet)'} value={formatOre(fc.start.balance)} sub={`pr. ${formatDate(fc.start.date)}`} />
            <StatTile label="Laveste saldo næste 3 mdr." value={formatOre(low.balance)} sub={`den ${formatDate(low.date)}`}
              tone={low.balance < 0 ? 'danger' : low.balance < toOre(data.settings.minBalanceWarning) ? 'warning' : undefined} />
          </div>
          <Card>
            <CardHeader title="Saldo de næste 90 dage"><a href="#/saldo" className="small">Se saldo →</a></CardHeader>
            <div className="card-body">
              <BalanceLegend showModelled={false} />
              <BalanceChart rows={chart.rows} warning={data.settings.minBalanceWarning} today={today} height={160} compact
                min={low ? { date: low.date, balance: low.balance / 100 } : undefined} />
            </div>
          </Card>
        </>
      )}
      <p className="small muted">Du har kun læseadgang, {myName}. Spørg Kristoffer, hvis noget ser forkert ud.</p>
    </div>
  )
}
