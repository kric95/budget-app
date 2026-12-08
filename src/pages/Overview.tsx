import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useData } from '../state/DataContext'
import { useBasics, useFlags, useSelectedMonth, useToday } from '../state/useDerived'
import { useDialogs } from '../features/Dialogs'
import { addMonths, formatDate, formatMonth, monthName, yearOf } from '../engine/months'
import { formatOre } from '../engine/money'
import { expectedToDate } from '../engine/budget'
import { paidCategoryToDate } from '../engine/paid'
import { openCorrections, transferStatus } from '../engine/transfers'
import type { Month } from '../types'
import { ActionCard, Button, Card, CardHeader, Dot, ProgressBar, StatTile, StatusChip, Table, Tabs, transferStatusLabel } from '../ui'

export default function Overview() {
  const { data } = useData()
  const { month } = useSelectedMonth()
  const today = useToday()
  const b = useBasics()
  const [tab, setTab] = useState<'this' | 'next'>('this')
  const { connection } = useData()
  const viewer = connection.role === 'viewer'
  const flags = useFlags()
  const { runFlagAction } = useDialogs()
  const [showAll, setShowAll] = useState(false)
  const attention = flags.filter((f) => f.severity !== 'info').length
  const infoCount = flags.length - attention
  const primaryFlags = flags.filter((f) => f.severity !== 'info')
  const shownFlags = showAll ? flags : primaryFlags.slice(0, 6)
  const hidden = flags.length - shownFlags.length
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

  return (
    <div className="stack">
      {attention === 0 ? (
        <div className="alert alert-ok" role="status">
          <CheckCircle2 aria-hidden />
          <strong>Alt er i orden – overførslerne passer til budgettet.</strong>
        </div>
      ) : (
        <div className={`alert ${flags.some((f) => f.severity === 'error') ? 'alert-error' : 'alert-warning'}`} role="status">
          <AlertTriangle aria-hidden />
          <strong>{attention === 1 ? '1 ting kræver din opmærksomhed' : `${attention} ting kræver din opmærksomhed`}</strong>
        </div>
      )}

      {shownFlags.length > 0 && (
        <section className="stack-sm" aria-labelledby="todo">
          <h2 id="todo" style={{ fontSize: 18 }}>{viewer ? 'Det skal du være opmærksom på' : 'Det skal du gøre'}</h2>
          {shownFlags.map((f) => (
            <ActionCard
              key={f.key}
              severity={f.severity}
              title={f.title}
              body={f.body}
              primary={f.primary && { label: f.primary.label, onClick: () => runFlagAction(f.primary!.action) }}
              secondary={f.secondary && { label: f.secondary.label, onClick: () => runFlagAction(f.secondary!.action) }}
            />
          ))}
          {(hidden > 0 || showAll) && (
            <div>
              <Button size="sm" variant="ghost" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Vis færre' : `Vis alle (${hidden} mere${infoCount ? ', inkl. info' : ''})`}
              </Button>
            </div>
          )}
        </section>
      )}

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
        <StatTile label="Laveste saldo næste 3 mdr." value="–" sub="Prognosen kommer i en senere version" />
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
          { key: 'exp', header: 'Skal være', align: 'right', render: (r) => <strong>{formatOre(r.s.expected)}</strong> },
          { key: 'bank', header: 'Sat op i banken', align: 'right', render: (r) => formatOre(r.s.bank) },
          { key: 'rec', header: 'Modtaget', align: 'right', render: (r) => (r.s.received === null ? <span className="subtle">–</span> : formatOre(r.s.received)) },
          { key: 'status', header: 'Status', render: (r) => { const l = transferStatusLabel(r.s); return <StatusChip tone={l.tone}>{l.label}</StatusChip> } },
        ]}
      />
      <div className="row" style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', gap: 24 }}>
        {persons.map(({ p, expected, corrections }) => (
          <span key={p.id} className="small">
            <span className="muted">{p.name} i alt: </span>
            <strong className="num">{formatOre(expected + corrections)}</strong>
            {corrections !== 0 && (
              <span className="muted"> (inkl. engangsudligning {formatOre(corrections, { sign: true })})</span>
            )}
          </span>
        ))}
      </div>
    </>
  )
}

