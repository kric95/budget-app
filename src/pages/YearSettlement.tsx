import { useMemo, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { useData } from '../state/DataContext'
import { useBasics, useSelectedMonth, useToday } from '../state/useDerived'
import { addCorrection } from '../state/actions'
import { yearSettlement, type SettlementProposal } from '../engine/settlement'
import { runningBalance } from '../engine/running'
import { formatOre, fromOre } from '../engine/money'
import { formatMonth, monthName, monthOf, yearOf } from '../engine/months'
import { newId } from '../engine/ids'
import { Button, Card, CardHeader, InfoTip, Modal, YearPicker, useToast } from '../ui'

const dev = (o: number) => (o === 0 ? '0 kr.' : formatOre(o, { sign: true }))

export default function YearSettlement() {
  const { data, canEdit, dispatch } = useData()
  const today = useToday()
  const toast = useToast()
  const b = useBasics()
  const { month } = useSelectedMonth()
  const [year, setYear] = useState(yearOf(month))
  const [confirm, setConfirm] = useState<SettlementProposal | null>(null)
  const s = useMemo(() => yearSettlement(data, year, today), [data, year, today])
  const cur = monthOf(today)
  const toDateLabel = year < yearOf(cur) ? 'Hele året' : year > yearOf(cur) ? '–' : `Til og med ${monthName(cur)}`

  const sentence = (name: string, ore: number) =>
    ore === 0
      ? `${name} har overført præcis det, budgettet krævede i ${year}.`
      : ore < 0
        ? `${name} har i ${year} overført ${formatOre(-ore)} mere end budgettet krævede.`
        : `${name} har i ${year} overført ${formatOre(ore)} mindre end budgettet krævede.`

  const create = (p: SettlementProposal) => {
    const name = b.personName(p.personId)
    dispatch({
      message: p.amount < 0 ? `Udbetaling: ${formatOre(-p.amount)} til ${name} (udligning af ${year})` : `Udligning: ${name} +${formatOre(p.amount)} (udligning af ${year})`,
      apply: (d) => addCorrection(d, {
        id: newId('c'), personId: p.personId, month: p.month, amount: fromOre(p.amount), reason: p.reason,
        settled: false, createdAt: today, appliesTo: `${year}-12`,
      }),
    })
    toast(p.amount < 0
      ? `Oprettet: udbetal ${formatOre(-p.amount)} til ${name} i ${formatMonth(p.month)}. Den står på Overblik, indtil den er udbetalt.`
      : `Oprettet: ${name} overfører ${formatOre(p.amount)} ekstra i ${formatMonth(p.month)}. Den står på Overblik, indtil den er modtaget.`)
    setConfirm(null)
  }

  return (
    <div className="stack">
      <div className="row">
        <YearPicker value={year} onChange={setYear} />
        <span className="small muted">+ = har overført for lidt · − = har overført for meget</span>
      </div>
      <p className="small muted" style={{ maxWidth: 760 }}>
        Årsopgørelsen sammenligner det, I skulle overføre ifølge budget og aftaler ("Skal være"), med det, der faktisk er overført.
        Måneder uden import regnes med det beløb, der er sat op i banken. "Hele året" medtager også resten af året.
      </p>

      {data.settings.persons.map((p) => {
        const ps = s.persons.find((x) => x.personId === p.id)!
        const lines = s.lines.filter((l) => l.personId === p.id)
        const proposal = s.proposals.find((x) => x.personId === p.id)
        return (
          <Card key={p.id}>
            <CardHeader title={p.name} />
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Overførsel</th>
                    <th className="r">{toDateLabel}<InfoTip text="Afvigelse fra januar til og med indeværende måned." /></th>
                    <th className="r">Hele året<InfoTip text="Alle 12 måneder. Fremtidige måneder regnes med det, der er sat op i banken nu." /></th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.lineId}>
                      <td>{b.lineById.get(l.lineId)?.name}</td>
                      <td className="r num">{dev(l.toDate)}</td>
                      <td className="r num">{dev(l.fullYear)}</td>
                    </tr>
                  ))}
                  <tr className="sum-row">
                    <th scope="row">I alt</th>
                    <td className="r num"><strong>{dev(ps.toDate)}</strong></td>
                    <td className="r num"><strong>{dev(ps.fullYear)}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="card-body stack-sm" style={{ borderTop: '1px solid var(--border)' }}>
              <p><strong>{sentence(p.name, ps.fullYear)}</strong></p>
              {ps.settled !== 0 && (
                <p className="small">
                  Allerede udlignet: <span className="num">{formatOre(Math.abs(ps.settled))}</span> ({ps.settled < 0 ? 'udbetalt/udbetales' : 'ekstra overført'}).
                  {' '}Tilbage: <strong className="num">{dev(ps.remaining)}</strong>
                </p>
              )}
              {proposal ? (
                <div className="row">
                  <span className="small muted">
                    Forslag: {proposal.amount < 0
                      ? `udbetal ${formatOre(-proposal.amount)} til ${p.name} fra budgetkontoen i ${formatMonth(proposal.month)}.`
                      : `${p.name} overfører ${formatOre(proposal.amount)} ekstra i ${formatMonth(proposal.month)}.`}
                  </span>
                  {canEdit && <Button variant="primary" size="sm" onClick={() => setConfirm(proposal)}>Udlign i {formatMonth(proposal.month)}…</Button>}
                </div>
              ) : (
                <p className="ok-text small"><CheckCircle2 size={16} /> Intet at udligne{ps.settled !== 0 ? ' – det er allerede gjort' : ''}.</p>
              )}
            </div>
          </Card>
        )
      })}

      {data.posts.filter((p) => p.runningFrom).map((p) => {
        const r = runningBalance(data, p, year < yearOf(cur) ? `${year}-12` : cur)
        if (!r) return null
        return (
          <Card key={p.id} className="card-pad">
            <strong>{p.name}: løbende saldo {formatOre(r.balance, { sign: true })}</strong>
            <p className="small muted" style={{ marginTop: 4 }}>
              {r.balance > 0
                ? `Der er indbetalt ${formatOre(r.balance)} mere end brugt siden ${formatMonth(r.from)}. Det kan betales tilbage nu eller føres videre.`
                : r.balance < 0
                  ? `Der mangler ${formatOre(-r.balance)} siden ${formatMonth(r.from)} – overfør beløbet med teksten "el til bil".`
                  : 'Går præcis op.'}
            </p>
          </Card>
        )
      })}

      {confirm && (
        <Modal open onClose={() => setConfirm(null)} title={`Udligning af ${year}`} footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Annullér</Button>
            <Button variant="primary" onClick={() => create(confirm)}>Opret</Button>
          </>
        }>
          <div className="stack">
            {confirm.amount < 0 ? (
              <p>
                <strong>Udbetal {formatOre(-confirm.amount)} til {b.personName(confirm.personId)}</strong> fra budgetkontoen i {formatMonth(confirm.month)}.
                De faste overførsler ændres ikke.
              </p>
            ) : (
              <p>
                <strong>{b.personName(confirm.personId)} overfører {formatOre(confirm.amount)} ekstra</strong> i {formatMonth(confirm.month)}.
              </p>
            )}
            <p className="small muted">
              Beløbet er afrundet til hele kroner. Det kommer på Overblik som en opgave, indtil det er {confirm.amount < 0 ? 'udbetalt' : 'modtaget'} –
              og når det dukker op i en import, kobles det automatisk i indbakken.
            </p>
          </div>
        </Modal>
      )}
    </div>
  )
}
