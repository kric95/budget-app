import { useMemo, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { useData } from '../state/DataContext'
import { useBasics, useFlags, useSelectedMonth, useToday } from '../state/useDerived'
import { MonthReview } from '../features/MonthReview'
import { addDays, addMonths, formatDate, formatMonth, monthName, yearOf } from '../engine/months'
import { balanceChartData } from '../features/balanceData'
import { BalanceChart, BalanceLegend } from '../features/BalanceChart'
import { formatOre, fromOre, toOre } from '../engine/money'
import { expectedToDate } from '../engine/budget'
import { paidCategoryToDate } from '../engine/paid'
import { openCorrections, openPayouts, transferStatus } from '../engine/transfers'
import type { Month } from '../types'
import { ActionCard, Card, CardHeader, Dot, ProgressBar, StatTile, StatusChip, Table, Tabs, transferStatusLabel } from '../ui'

export default function Overview() {
  const { data } = useData()
  const { month } = useSelectedMonth()
  const today = useToday()
  const b = useBasics()
  const [tab, setTab] = useState<'this' | 'next'>('this')
  const { connection } = useData()
  const viewer = connection.role === 'viewer'
  const flags = useFlags()
  const attention = flags.filter((f) => f.severity !== 'info').length
  const shownMonth = tab === 'this' ? month : addMonths(month, 1)

  // Nøgletal
  const lastModelledMonth = Object.keys(b.modelled).at(-1)
  const received = b.sortedLines.filter((l) => transferStatus(data, l, month, today, b.lastCsv).received !== null).length
  const activeLines = b.sortedLines.filter((l) => transferStatus(data, l, month, today, b.lastCsv).bank > 0).length

  const categories = useMemo(
    () =>
      b.sortedCategories.map((c) => {
        const expected = data.posts.filter((p) => p.categoryId === c.id).reduce((s, p) => s + expectedToDate(p, month), 0)
        const paid = paidCategoryToDate(data, c.id, month)
        return { cat: c, expected, paid, diff: paid - expected }
      }),
    [data, month, b.sortedCategories],
  )
  const totalExpected = categories.reduce((s, c) => s + c.expected, 0)
  const totalPaid = categories.reduce((s, c) => s + c.paid, 0)
  const lastImport = data.importLog.at(-1)
  const chart = useMemo(() => balanceChartData(data, today, 90, addDays(today, -30)), [data, today])
  // Laveste forventede saldo (øre)
  const low90 = chart.fc
    ? chart.fc.points.reduce((m, p) => (p.balance < m.balance ? { date: p.date, balance: p.balance } : m), { date: chart.fc.start.date, balance: chart.fc.start.balance })
    : null

  return (
    <div className="stack">
      {viewer ? (
        <>
          {attention === 0 ? (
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
        </>
      ) : (
        <MonthReview month={month} />
      )}

      <h2 style={{ fontSize: 18, marginTop: 8 }}>Nøgletal</h2>
      <div className="tiles">
        {b.latestBalance ? (
          <StatTile label="Saldo nu" value={formatOre(b.latestBalance.balance)} sub={`pr. ${formatDate(b.latestBalance.date)}`} />
        ) : lastModelledMonth ? (
          <StatTile
            label="Saldo (beregnet)"
            value={formatOre(b.modelled[lastModelledMonth])}
            sub={`ultimo ${formatMonth(lastModelledMonth)} · importér CSV for faktisk saldo`}
          />
        ) : (
          <StatTile label="Saldo nu" value="–" sub="Ingen data endnu" />
        )}
        {low90 ? (
          <StatTile label="Laveste saldo næste 3 mdr." value={formatOre(low90.balance)} sub={`den ${formatDate(low90.date)}`}
            tone={low90.balance < 0 ? 'danger' : low90.balance < toOre(data.settings.minBalanceWarning) ? 'warning' : undefined} />
        ) : (
          <StatTile label="Laveste saldo næste 3 mdr." value="–" sub="Importér CSV for en prognose" />
        )}
        <StatTile
          label={`Overførsler i ${monthName(month)}`}
          value={`${received} af ${activeLines}`}
          sub={received === activeLines && activeLines > 0 ? 'Alle modtaget' : 'modtaget'}
        />
        <StatTile
          label="Trukket i år"
          value={formatOre(totalPaid)}
          sub={`af ${formatOre(totalExpected)} forventet til og med ${monthName(month)}`}
        >
          <div style={{ marginTop: 8 }}>
            <ProgressBar value={totalPaid} max={totalExpected} label="Trukket i forhold til forventet" />
          </div>
        </StatTile>
      </div>

      {chart.fc && (
        <Card>
          <CardHeader title="Saldo de næste 90 dage">
            <a href="#/saldo" className="small">Se saldo →</a>
          </CardHeader>
          <a href="#/saldo" className="mini-chart card-body" aria-label="Gå til Saldo">
            <BalanceLegend showModelled={false} />
            <BalanceChart rows={chart.rows} warning={data.settings.minBalanceWarning} today={today} height={160} compact min={low90 ? { date: low90.date, balance: fromOre(low90.balance) } : undefined} />
          </a>
        </Card>
      )}

      <Card>
        <CardHeader title="Overførsler">
          <Tabs
            label="Vælg måned"
            value={tab}
            onChange={setTab}
            items={[
              { key: 'this', label: capitalize(monthName(month)) },
              { key: 'next', label: capitalize(monthName(addMonths(month, 1))) },
            ]}
          />
        </CardHeader>
        <TransfersTable month={shownMonth} />
      </Card>

      <Card>
        <CardHeader title={`Budget mod trukket i ${yearOf(month)}`}>
          <span className="small muted">jan.–{monthName(month).slice(0, 3)}. {yearOf(month)}</span>
        </CardHeader>
        <Table
          caption="Budget mod trukket pr. kategori"
          rows={categories}
          rowKey={(r) => r.cat.id}
          columns={[
            { key: 'cat', header: 'Kategori', render: (r) => <span className="row" style={{ gap: 8 }}><Dot color={r.cat.color} />{r.cat.name}</span> },
            { key: 'exp', header: 'Forventet til dato', align: 'right', render: (r) => formatOre(r.expected) },
            { key: 'paid', header: 'Trukket til dato', align: 'right', render: (r) => formatOre(r.paid) },
            {
              key: 'bar', header: '', hideOnMobile: true,
              render: (r) => (
                <div style={{ minWidth: 120 }}>
                  <ProgressBar value={r.paid} max={r.expected} tone={r.paid > r.expected * 1.1 && r.paid - r.expected > 10000 ? 'warning' : undefined} label={`${r.cat.name}: trukket i forhold til forventet`} />
                </div>
              ),
            },
            { key: 'diff', header: 'Forskel', align: 'right', render: (r) => <DiffText ore={r.diff} /> },
          ]}
        />
      </Card>

      <p className="small muted">
        {lastImport
          ? `Seneste import: ${formatDate(lastImport.importedAt.slice(0, 10), true)} · ${lastImport.new} posteringer`
          : `Ingen import endnu. Tallene frem til ${formatMonth(addMonths(data.settings.importStartDate.slice(0, 7), -1))} kommer fra Excel.`}
      </p>
    </div>
  )
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Forskel trukket − forventet forklaret i ord. */
function DiffText({ ore }: { ore: number }) {
  if (Math.abs(ore) < 100) return <span className="muted">som forventet</span>
  return ore > 0 ? (
    <span style={{ color: 'var(--warning-text)' }}>{formatOre(ore)} mere</span>
  ) : (
    <span className="muted">{formatOre(-ore)} mindre</span>
  )
}

export function TransfersTable({ month }: { month: Month }) {
  const { data } = useData()
  const today = useToday()
  const b = useBasics()
  const rows = b.sortedLines
    .map((line) => ({ line, s: transferStatus(data, line, month, today, b.lastCsv) }))
    .filter((r) => r.s.expected !== 0 || r.s.bank !== 0 || r.s.received !== null)
  const persons = data.settings.persons.map((p) => {
    const own = rows.filter((r) => r.line.personId === p.id)
    return {
      p,
      expected: own.reduce((s, r) => s + r.s.expected, 0),
      corrections: openCorrections(data, p.id, month),
      payouts: openPayouts(data, p.id, month),
    }
  })
  return (
    <>
      <Table
        caption={`Overførsler i ${formatMonth(month)}`}
        rows={rows}
        rowKey={(r) => r.line.id}
        mobileTitle={(r) => `${b.personName(r.line.personId)} – ${r.line.name}`}
        columns={[
          { key: 'person', header: 'Person', hideOnMobile: true, render: (r) => b.personName(r.line.personId) },
          { key: 'line', header: 'Overførsel', hideOnMobile: true, render: (r) => r.line.name },
          { key: 'exp', header: 'Skal være', info: 'Skal være', align: 'right', render: (r) => <strong>{formatOre(r.s.expected)}</strong> },
          { key: 'bank', header: 'Sat op i banken', info: 'Sat op i banken', align: 'right', render: (r) => formatOre(r.s.bank) },
          { key: 'rec', header: 'Modtaget', info: 'Modtaget', align: 'right', render: (r) => (r.s.received === null ? <span className="subtle">–</span> : formatOre(r.s.received)) },
          { key: 'status', header: 'Status', render: (r) => { const l = transferStatusLabel(r.s); return <StatusChip tone={l.tone}>{l.label}</StatusChip> } },
        ]}
      />
      <div className="row" style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', gap: 24 }}>
        {persons.map(({ p, expected, corrections, payouts }) => (
          <span key={p.id} className="small">
            <span className="muted">{p.name} i alt: </span>
            <strong className="num">{formatOre(expected + corrections)}</strong>
            {corrections !== 0 && (
              <span className="muted"> (inkl. {formatOre(corrections)} ekstra)</span>
            )}
            {payouts !== 0 && <span className="muted"> · udbetales {formatOre(payouts)} til {p.name}</span>}
          </span>
        ))}
      </div>
    </>
  )
}

