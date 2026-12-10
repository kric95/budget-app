import { useMemo } from 'react'
import { CheckCircle2, Landmark, Plus, Trash2 } from 'lucide-react'
import { useDialogs } from '../features/Dialogs'
import { deleteCorrection, settleCorrection } from '../state/actions'
import { addMonths } from '../engine/months'
import { useData } from '../state/DataContext'
import { useBasics, useSelectedMonth, useToday } from '../state/useDerived'
import { actualTransfer, transferStatus } from '../engine/transfers'
import { anchorRuleText, activeAnchor, poolAmountsByPerson, expectedTransfer } from '../engine/pools'
import { yearSettlement } from '../engine/settlement'
import { formatKr, formatOre, toOre } from '../engine/money'
import { formatMonth, formatMonthShort, monthName, yearMonths, yearOf } from '../engine/months'
import { Button, Card, CardHeader, InfoTip, StatusChip, transferStatusLabel } from '../ui'

const MONTH_LETTERS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

export default function Transfers() {
  const { data, canEdit, dispatch } = useData()
  const { openBankUpdate, openAnchorEditor, openCorrection } = useDialogs()
  const { month } = useSelectedMonth()
  const today = useToday()
  const b = useBasics()
  const year = yearOf(month)
  const settlement = useMemo(() => yearSettlement(data, year, today), [data, year, today])
  const months = yearMonths(year)

  const todo = b.sortedLines
    .map((line) => ({ line, s: transferStatus(data, line, month, today, b.lastCsv), n: transferStatus(data, line, addMonths(month, 1), today, b.lastCsv) }))
    .filter((x) => x.s.kind === 'fix' || x.n.kind === 'fix')

  return (
    <div className="stack">
      {canEdit && todo.length > 0 && (
        <div className="alert alert-warning">
          <div style={{ flex: 1 }}>
            <strong>{todo.length === 1 ? '1 fast overførsel skal rettes i banken' : `${todo.length} faste overførsler skal rettes i banken`}</strong>
            <div className="small">Ret beløbet i netbanken, og klik derefter "Registrér nyt beløb…" på kortet herunder. Så forsvinder tallet i menuen.</div>
          </div>
        </div>
      )}
      {data.settings.persons.map((p) => {
        const lines = b.sortedLines.filter((l) => l.personId === p.id)
        return (
          <section key={p.id} className="stack-sm">
            <h2 style={{ fontSize: 18 }}>{p.name}</h2>
            <div className="line-cards">
              {lines.map((line) => {
                const cur = transferStatus(data, line, month, today, b.lastCsv)
                const nxt = transferStatus(data, line, addMonths(month, 1), today, b.lastCsv)
                const useNext = cur.kind !== 'fix' && nxt.kind === 'fix'
                const s = useNext ? nxt : cur
                const sMonth = useNext ? addMonths(month, 1) : month
                const l = transferStatusLabel(s)
                return (
                  <Card key={line.id} className="card-pad line-card">
                    <div className="tile-label">{line.name}</div>
                    <div className="tile-value">{formatOre(s.expected)}</div>
                    <div className="tile-sub">Skal være i {monthName(sMonth)}<InfoTip term="Skal være" /></div>
                    <div className="row small" style={{ justifyContent: 'space-between', marginTop: 12 }}>
                      <span className="muted">Sat op i banken<InfoTip term="Sat op i banken" /></span>
                      <span className="num">{formatOre(s.bank)}</span>
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <StatusChip tone={l.tone}>{l.label}</StatusChip>
                    </div>
                    {canEdit && (
                      <Button size="sm" variant={s.kind === 'fix' ? 'primary' : 'ghost'} icon={<Landmark size={14} />} style={{ marginTop: 12 }}
                        onClick={() => openBankUpdate({ lineId: line.id, amount: s.expected, from: sMonth })}>
                        {s.kind === 'fix' ? 'Registrér nyt beløb…' : 'Ændret i banken?'}
                      </Button>
                    )}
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
        <CardHeader title={<>Fordelingsregler<InfoTip term="Fordeling" /></>} />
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
                {canEdit && (
                  <Button size="sm" variant="ghost" style={{ marginTop: 8 }} onClick={() => openAnchorEditor({ poolId: pool.id, from: month })}>
                    Ny aftale fra…
                  </Button>
                )}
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
        <CardHeader title={<>Engangsudligninger<InfoTip term="Engangsudligning" /></>}>
          {canEdit && <Button size="sm" icon={<Plus size={14} />} onClick={() => openCorrection(addMonths(month, 1))}>Ny udligning / udbetaling</Button>}
        </CardHeader>
        {data.corrections.length === 0 ? (
          <p className="card-body muted">Ingen engangsudligninger. De bruges, når nogen skal overføre ekstra eller mindre én måned.</p>
        ) : (
          <ul className="plain-list card-body">
            {[...data.corrections].sort((x, y) => (x.month < y.month ? 1 : -1)).map((c) => (
              <li key={c.id}>
                {c.amount >= 0
                  ? <><strong>{b.personName(c.personId)}</strong> overfører {formatKr(c.amount)} ekstra i {formatMonth(c.month)}</>
                  : <>Udbetal {formatKr(-c.amount)} til <strong>{b.personName(c.personId)}</strong> i {formatMonth(c.month)}</>}
                <span className="small muted"> · {c.reason}{c.settled ? ' · afregnet' : ''}</span>
                {canEdit && (
                  <span className="row" style={{ display: 'inline-flex', marginLeft: 8, gap: 4 }}>
                    {!c.settled && (
                      <Button size="sm" variant="ghost" icon={<CheckCircle2 size={14} />}
                        onClick={() => dispatch({ message: 'Udligning afregnet', apply: (d) => settleCorrection(d, c.id) })}>
                        {c.amount < 0 ? 'Udbetalt' : 'Afregnet'}
                      </Button>
                    )}
                    <button className="btn btn-ghost icon-btn" aria-label="Slet udligning"
                      onClick={() => dispatch({ message: `Udligning slettet: ${c.reason}`, apply: (d) => deleteCorrection(d, c.id) })}>
                      <Trash2 size={14} />
                    </button>
                  </span>
                )}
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
