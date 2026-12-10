import { useMemo, useState } from 'react'
import type { Month, Schedule } from '../types'
import { useData } from '../state/DataContext'
import { changePaymentAgreement, dismissFlag } from '../state/actions'
import { chargeFactor, postMonthly } from '../engine/budget'
import { expectedTransfer } from '../engine/pools'
import { bankAmount } from '../engine/transfers'
import { formatOre, toOre } from '../engine/money'
import { addMonths, formatMonth, formatMonthShort } from '../engine/months'
import { Button, Modal, MonthPicker, MoneyField, RadioGroup, TextField, useToast } from '../ui'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

export interface PaymentChangeInput {
  postId: string
  /** Foreslået sidste måned for den gamle aftale. */
  lastMonth: Month
  /** Handlingskort der skal skjules, når den nye aftale er gemt. */
  dismissKey?: string
}

/** Ny betalingsaftale: den gamle stopper, en ny starter med ny frekvens og nyt beløb. */
export function PaymentChangeDialog({ input, onClose }: { input: PaymentChangeInput; onClose: () => void }) {
  const { data, dispatch } = useData()
  const toast = useToast()
  const old = data.posts.find((p) => p.id === input.postId)!
  const [lastMonth, setLastMonth] = useState(input.lastMonth)
  const [start, setStart] = useState(addMonths(input.lastMonth, 1))
  const [schedType, setSchedType] = useState<'monthly' | 'months'>('monthly')
  const [months, setMonths] = useState<number[]>([])
  const [per, setPer] = useState<'charge' | 'month'>('charge')
  const [amount, setAmount] = useState<number | null>(null)
  const [name, setName] = useState(`${old.name} (ny aftale)`)
  const [note, setNote] = useState('')

  const schedule: Schedule = schedType === 'monthly' ? { type: 'monthly' } : { type: 'months', months: [...months].sort((a, b) => a - b) }
  const factor = chargeFactor({ ...old, schedule })
  const newMonthly = amount === null ? null : per === 'charge' && factor !== 1 ? Math.round(toOre(amount) / factor) : toOre(amount)
  const valid = newMonthly !== null && name.trim() && (schedType === 'monthly' || months.length > 0) && start > lastMonth

  const preview = useMemo(() => {
    if (!valid) return null
    try {
      const r = changePaymentAgreement(data, { postId: old.id, lastMonth, start, newMonthly: newMonthly!, schedule, name: name.trim(), note: note.trim() || undefined })
      return [...data.transferLines].sort((a, b) => a.order - b.order).map((l) => ({
        line: l,
        before: expectedTransfer(data, l.id, start),
        after: expectedTransfer(r.data, l.id, start),
        bank: bankAmount(l, start),
      })).filter((x) => x.before !== x.after)
    } catch { return null }
  }, [valid, data, old.id, lastMonth, start, newMonthly, schedType, months, name, note]) // eslint-disable-line

  const save = () => {
    if (!valid) return
    const c = { postId: old.id, lastMonth, start, newMonthly: newMonthly!, schedule, name: name.trim(), note: note.trim() || undefined }
    dispatch({
      message: `Ny betalingsaftale: ${old.name} → ${c.name} fra ${formatMonthShort(start)}`,
      apply: (d) => {
        const nd = changePaymentAgreement(d, c).data
        return input.dismissKey ? dismissFlag(nd, input.dismissKey) : nd
      },
    })
    toast(preview && preview.length
      ? `Ny aftale gemt. Overførslerne ændres fra ${formatMonth(start)} – se Overblik trin 4 eller Overførsler for, hvad der skal rettes i banken.`
      : 'Ny aftale gemt. Overførslerne er uændrede.')
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={`Ny betalingsaftale: ${old.name}`} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Annullér</Button>
        <Button variant="primary" onClick={save} disabled={!valid}>Gem ny aftale</Button>
      </>
    }>
      <div className="stack">
        <p className="small muted">
          Bruges når en betaling skifter frekvens eller aftale fra en bestemt måned, fx et omlagt lån. Den gamle aftale beholdes i historikken, og en ny udgift overtager.
          Nu: {formatOre(postMonthly(old, lastMonth))}/md.{chargeFactor(old) !== 1 ? ` (${formatOre(Math.round(postMonthly(old, lastMonth) * chargeFactor(old)))} pr. træk)` : ''}.
        </p>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="field-label">Gamle aftale gælder til og med</span>
          <MonthPicker value={lastMonth} onChange={(m) => { setLastMonth(m); if (start <= m) setStart(addMonths(m, 1)) }} />
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="field-label">Ny aftale starter</span>
          <MonthPicker value={start} onChange={setStart} />
        </div>
        {start <= lastMonth && <div className="field-error">Den nye aftale skal starte efter den gamle.</div>}
        {addMonths(lastMonth, 1) < start && <p className="small muted">Der er ingen betaling fra {formatMonth(addMonths(lastMonth, 1))} til {formatMonth(addMonths(start, -1))}.</p>}
        <TextField label="Navn på den nye udgift" value={name} onChange={setName} />
        <RadioGroup legend="Den nye aftale trækkes" value={schedType} onChange={setSchedType} options={[
          { value: 'monthly', label: 'Hver måned' },
          { value: 'months', label: 'Bestemte måneder', description: 'fx kvartalsvis' },
        ]} />
        {schedType === 'months' && (
          <div className="month-checks" role="group" aria-label="Trækmåneder">
            {MONTHS.map((m, i) => (
              <label key={m} className="check">
                <input type="checkbox" checked={months.includes(i + 1)} onChange={(e) => setMonths((xs) => (e.target.checked ? [...xs, i + 1] : xs.filter((x) => x !== i + 1)))} />
                <span>{m}</span>
              </label>
            ))}
          </div>
        )}
        {factor !== 1 && (
          <RadioGroup legend="Beløbet er" value={per} onChange={setPer} options={[
            { value: 'charge', label: `pr. træk (${factor} mdr.)` },
            { value: 'month', label: 'pr. måned (udglattet)' },
          ]} />
        )}
        <MoneyField label={factor !== 1 && per === 'charge' ? 'Beløb pr. træk' : 'Beløb pr. måned'} value={amount} onChange={setAmount} />
        {newMonthly !== null && factor !== 1 && <p className="small muted">= {formatOre(newMonthly)} pr. måned i budgettet</p>}
        <TextField label="Note (valgfri)" value={note} onChange={setNote} placeholder="fx Lånet omlagt – nyt fastforrentet lån" />
        {preview && (
          <div className="explain">
            <h4>Det betyder for overførslerne fra {formatMonth(start)}</h4>
            {preview.length === 0 ? <p className="small">Ingen ændringer.</p> : (
              <ul>
                {preview.map((x) => (
                  <li key={x.line.id} className="small">
                    {data.settings.persons.find((p) => p.id === x.line.personId)?.name} – {x.line.name}: {formatOre(x.before)} → <strong>{formatOre(x.after)}</strong> (sat op: {formatOre(x.bank)})
                  </li>
                ))}
              </ul>
            )}
            <p className="small muted">Ændringen deles efter fordelingens aftale. Skal den deles anderledes, så ret aftalen under Overførsler → Fordelingsregler bagefter.</p>
          </div>
        )}
      </div>
    </Modal>
  )
}

