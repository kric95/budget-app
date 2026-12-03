import { useMemo } from 'react'
import { useData } from '../state/DataContext'
import { useBasics, useSelectedMonth, useToday } from '../state/useDerived'
import { actualTransfer, transferStatus } from '../engine/transfers'
import { anchorRuleText, activeAnchor, poolAmountsByPerson, expectedTransfer } from '../engine/pools'
import { yearSettlement } from '../engine/settlement'
import { formatKr, formatOre, toOre } from '../engine/money'
import { formatMonth, formatMonthShort, monthName, yearMonths, yearOf } from '../engine/months'
import { Card, CardHeader, StatusChip, transferStatusLabel } from '../ui'

const MONTH_LETTERS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

export default function Transfers() {
  const { data } = useData()
  const { month } = useSelectedMonth()
  const today = useToday()
  const b = useBasics()
  const year = yearOf(month)
  const settlement = useMemo(() => yearSettlement(data, year, today), [data, year, today])
  const months = yearMonths(year)

  return (
    <div className="stack">
      {data.settings.persons.map((p) => {
        const lines = b.sortedLines.filter((l) => l.personId === p.id)
        return (
          <section key={p.id} className="stack-sm">
            <h2 style={{ fontSize: 18 }}>{p.name}</h2>
            <div className="line-cards">
              {lines.map((line) => {
                const s = transferStatus(data, line, month, today, b.lastCsv)
                const l = transferStatusLabel(s)
                return (
                  <Card key={line.id} className="card-pad line-card">
                    <div className="tile-label">{line.name}</div>
                    <div className="tile-value">{formatOre(s.expected)}</div>
                    <div className="tile-sub">Skal være i {monthName(month)}</div>
                    <div className="row small" style={{ justifyContent: 'space-between', marginTop: 12 }}>
                      <span className="muted">Sat op i banken</span>
                      <span className="num">{formatOre(s.bank)}</span>
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <StatusChip tone={l.tone}>{l.label}</StatusChip>
                    </div>
                  </Card>
                )
              })}
            </div>
          </section>
        )
      })}

      <Card>
        <CardHeader title={`Afvigelser ${year}`}>
          <span className="small muted">+ = overført for lidt · − = overført for meget</span>
        </CardHeader>
        <div className="table-wrap">
          <table className="table dev-grid">
            <caption className="sr-only">Afvigelse pr. overførsel og måned i {year}</caption>
            <thead>
              <tr>
                <th scope="col">Overførsel</th>
                {MONTH_LETTERS.map((m) => <th key={m} scope="col" className="r">{m}</th>)}
                <th scope="col" className="r">I år til dato</th>
                <th scope="col" className="r">Hele året</th>
              </tr>
            </thead>
            <tbody>
              {data.settings.persons.map((p) => {
                const rows = settlement.lines.filter((l) => l.personId === p.id)
                const tot = settlement.persons.find((x) => x.personId === p.id)!
                return [
                  ...rows.map((r) => {
                    const line = b.lineById.get(r.lineId)!
                    return (
                      <tr key={r.lineId}>
                        <th scope="row" className="line-name"><span className="small muted">{p.name}</span><br />{line.name}</th>
                        {r.months.map((dev, i) => {
                          const m = months[i]
                          const act = actualTransfer(data, line, m)
                          const title = `${formatMonth(m)}: Skal være ${formatKr(expectedTransfer(data, line.id, m) / 100, { noUnit: true })} · Faktisk ${formatKr(act.amount / 100, { noUnit: true })}${act.source === 'assumed' ? ' (antaget)' : ''} · ${formatKr(dev / 100, { sign: true, noUnit: true })}`
                          return (
                            <td key={m} className={`r cell ${dev > 0 ? 'under' : dev < 0 ? 'over' : 'zero'}`} title={title}>
                              {dev === 0 ? '0' : formatKr(dev / 100, { sign: true, noUnit: true })}
                            </td>
                          )
                        })}
                        <td className="r"><Dev ore={r.toDate} /></td>
                        <td className="r"><Dev ore={r.fullYear} /></td>
                      </tr>
                    )
                  }),
                  <tr key={`${p.id}-sum`} className="sum-row">
                    <th scope="row">{p.name} i alt</th>
                    <td colSpan={12} className="small muted">{explain(p.name, tot.fullYear, year)}</td>
                    <td className="r"><Dev ore={tot.toDate} strong /></td>
                    <td className="r"><Dev ore={tot.fullYear} strong /></td>
                  </tr>,
                ]
              })}
            </tbody>
          </table>
        </div>
        <p className="small muted" style={{ padding: '12px 20px', borderTop: '1px solid var(--border)' }}>
          Måneder uden importerede posteringer regnes med beløbet, der er sat op i banken (antaget). Hold musen over en celle for detaljer.
        </p>
      </Card>

      <Card>
        <CardHeader title="Fordelingsregler" />
        <div className="card-body pool-grid">
          {data.pools.map((pool) => {
            const a = activeAnchor(pool, month)
            const amounts = poolAmountsByPerson(data, pool.id, month)
            const history = [...pool.anchors].sort((x, y) => (x.from < y.from ? 1 : -1))
            return (
              <div key={pool.id} className="pool-card">
                <h3>{pool.name}</h3>
                <div className="num" style={{ marginTop: 4 }}>
                  {data.settings.persons
                    .filter((p) => amounts[p.id] !== undefined && (amounts[p.id] !== 0 || Object.values(amounts).every((v) => v === 0)))
                    .map((p) => `${p.name} ${formatOre(amounts[p.id], { noUnit: true })}`)
                    .join(' · ') || '–'}{' '}
                  <span className="muted">pr. md. i {monthName(month)}</span>
                </div>
                {a && <div className="small muted" style={{ marginTop: 2 }}>{anchorRuleText(data, a)}</div>}
                <details style={{ marginTop: 8 }}>
                  <summary className="small">Aftaler ({history.length})</summary>
                  <ol className="timeline" style={{ marginTop: 8 }}>
                    {history.map((h) => (
                      <li key={h.from}>
                        <div className="small">
                          <strong>fra {formatMonthShort(h.from)}</strong> ·{' '}
                          {Object.entries(h.amounts)
                            .map(([lineId, v]) => {
                              const l = b.lineById.get(lineId)
                              return `${l ? `${b.personName(l.personId)} – ${l.name}` : lineId} ${formatKr(v, { noUnit: true })}`
                            })
                            .join(', ')}
                        </div>
                        <div className="small muted">{anchorRuleText(data, h)}</div>
                        {h.note && <div className="small muted">{h.note}</div>}
                      </li>
                    ))}
                  </ol>
                </details>
              </div>
            )
          })}
        </div>
      </Card>

      <Card>
        <CardHeader title="Engangsudligninger" />
        {data.corrections.length === 0 ? (
          <p className="card-body muted">Ingen engangsudligninger. De bruges, når nogen skal overføre ekstra eller mindre én måned.</p>
        ) : (
          <ul className="plain-list card-body">
            {[...data.corrections].sort((x, y) => (x.month < y.month ? 1 : -1)).map((c) => (
              <li key={c.id}>
                <strong>{b.personName(c.personId)}</strong> overfører {formatKr(Math.abs(c.amount))} {c.amount >= 0 ? 'ekstra' : 'mindre'} i {formatMonth(c.month)}
                <span className="small muted"> · {c.reason}{c.settled ? ' · afregnet' : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function Dev({ ore, strong }: { ore: number; strong?: boolean }) {
  const text = ore === 0 ? '0' : formatOre(ore, { sign: true, noUnit: true })
  return strong ? <strong className="num">{text}</strong> : <span className="num">{text}</span>
}

function explain(name: string, ore: number, year: number): string {
  if (Math.abs(ore) < toOre(0.005)) return `${name} har overført det, budgettet krævede i ${year}.`
  return ore < 0
    ? `${name} har i ${year} overført ${formatOre(-ore)} mere end budgettet krævede.`
    : `${name} har i ${year} overført ${formatOre(ore)} mindre end budgettet krævede.`
}
