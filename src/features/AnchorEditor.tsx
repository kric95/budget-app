import { useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { Month, PersonId } from '../types'
import { useData } from '../state/DataContext'
import { ActionError, setAnchor } from '../state/actions'
import { activeAnchor, findPool, poolAmounts } from '../engine/pools'
import { poolBudget } from '../engine/budget'
import { formatOre, fromOre, toOre } from '../engine/money'
import { formatMonthShort } from '../engine/months'
import { Button, Modal, MonthPicker, MoneyField, TextField, useToast } from '../ui'

export interface AnchorInput { poolId: string; from: Month }

/** Ny aftale for en fordeling: beløb pr. overførsel + hvordan senere ændringer deles. */
export function AnchorEditor({ input, onClose }: { input: AnchorInput; onClose: () => void }) {
  const { data, dispatch } = useData()
  const toast = useToast()
  const pool = findPool(data, input.poolId)!
  const persons = data.settings.persons
  const [from, setFrom] = useState(input.from)
  const current = activeAnchor(pool, from)
  const lineIds = useMemo(() => {
    const ids = new Set<string>([...Object.values(pool.defaultLines), ...pool.anchors.flatMap((a) => Object.keys(a.amounts))])
    return [...data.transferLines].sort((a, b) => a.order - b.order).map((l) => l.id).filter((id) => ids.has(id))
  }, [pool, data.transferLines])
  const [amounts, setAmounts] = useState<Record<string, number | null>>(() => {
    const now = poolAmounts(data, pool.id, input.from)
    return Object.fromEntries(lineIds.map((id) => [id, fromOre(now[id] ?? 0)]))
  })
  const [shares, setShares] = useState<Record<PersonId, number | null>>(() =>
    Object.fromEntries(persons.map((p) => [p.id, Math.round((current?.changeShares[p.id] ?? 0) * 100)])),
  )
  const [roundPersonId, setRound] = useState<PersonId>(current?.roundPersonId ?? persons[0].id)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const budget = poolBudget(data, pool.id, from)
  const sum = lineIds.reduce((s, id) => s + toOre(amounts[id] ?? 0), 0)
  const shareSum = persons.reduce((s, p) => s + (shares[p.id] ?? 0), 0)
  const ok = sum === budget && shareSum === 100
  const replaces = pool.anchors.some((a) => a.from === from)
  const lineLabel = (id: string) => {
    const l = data.transferLines.find((x) => x.id === id)!
    return `${persons.find((p) => p.id === l.personId)?.name} – ${l.name}`
  }

  const save = () => {
    const anchor = {
      from,
      amounts: Object.fromEntries(lineIds.filter((id) => (amounts[id] ?? 0) !== 0 || Object.values(pool.defaultLines).includes(id)).map((id) => [id, amounts[id] ?? 0])),
      changeShares: Object.fromEntries(persons.map((p) => [p.id, (shares[p.id] ?? 0) / 100])),
      roundPersonId,
      ...(note.trim() ? { note: note.trim() } : {}),
    }
    try {
      setAnchor(data, pool.id, anchor) // validér først
    } catch (e) {
      setError(e instanceof ActionError ? e.message : 'Aftalen kunne ikke gemmes')
      return
    }
    dispatch({ message: `Aftale: ${pool.name} fra ${formatMonthShort(from)}`, apply: (d) => setAnchor(d, pool.id, anchor) })
    toast(`Ny aftale for ${pool.name} fra ${formatMonthShort(from)}`)
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={`Aftale for ${pool.name}`} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Annullér</Button>
        <Button variant="primary" onClick={save} disabled={!ok}>Gem aftale</Button>
      </>
    }>
      <div className="stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="field-label">Gælder fra</span>
          <MonthPicker value={from} onChange={setFrom} />
        </div>
        {replaces && <div className="alert alert-warning"><AlertTriangle aria-hidden />Erstatter aftalen fra {formatMonthShort(from)}.</div>}
        <div className="stack-sm">
          <span className="field-label">Beløb pr. måned</span>
          {lineIds.map((id) => (
            <MoneyField key={id} label={lineLabel(id)} value={amounts[id] ?? null} onChange={(v) => setAmounts((a) => ({ ...a, [id]: v }))} />
          ))}
          <div className={sum === budget ? 'alert alert-ok' : 'alert alert-warning'} role="status">
            {sum === budget
              ? `OK – passer med budgettet (${formatOre(budget)})`
              : sum < budget
                ? `Mangler ${formatOre(budget - sum)} (budget ${formatOre(budget)})`
                : `${formatOre(sum - budget)} for meget (budget ${formatOre(budget)})`}
          </div>
        </div>
        <div className="stack-sm">
          <span className="field-label">Senere ændringer i budgettet deles</span>
          <div className="two-col">
            {persons.map((p) => (
              <label key={p.id} className="field">
                <span className="field-label">{p.name} (%)</span>
                <input className="input num" inputMode="numeric" value={shares[p.id] ?? ''} onChange={(e) => {
                  const n = e.target.value === '' ? null : Number(e.target.value.replace(',', '.'))
                  setShares((s) => ({ ...s, [p.id]: n !== null && Number.isFinite(n) ? n : null }))
                }} />
              </label>
            ))}
          </div>
          {shareSum !== 100 && <div className="field-error">Andelene skal give 100 % (nu {shareSum} %).</div>}
          <label className="field">
            <span className="field-label">Afrund til hele kroner for</span>
            <select className="input" value={roundPersonId} onChange={(e) => setRound(e.target.value)}>
              {persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
        <TextField label="Note (valgfri)" value={note} onChange={setNote} placeholder="fx Ny fordeling aftalt" />
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </Modal>
  )
}
