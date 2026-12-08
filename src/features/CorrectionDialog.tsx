import { useState } from 'react'
import type { Month, PersonId } from '../types'
import { useData } from '../state/DataContext'
import { addCorrection } from '../state/actions'
import { newId } from '../engine/ids'
import { formatKr } from '../engine/money'
import { formatMonthShort } from '../engine/months'
import { Button, Modal, MonthPicker, MoneyField, RadioGroup, TextField, useToast } from '../ui'

export function CorrectionDialog({ month, today, onClose, initial }: {
  month: Month
  today: string
  onClose: () => void
  initial?: { personId: PersonId; amount: number; reason: string }
}) {
  const { data, dispatch } = useData()
  const toast = useToast()
  const [personId, setPersonId] = useState<PersonId>(initial?.personId ?? data.settings.persons[0].id)
  const [m, setM] = useState(month)
  const [dir, setDir] = useState<'extra' | 'less'>(initial && initial.amount < 0 ? 'less' : 'extra')
  const [amount, setAmount] = useState<number | null>(initial ? Math.abs(initial.amount) : null)
  const [reason, setReason] = useState(initial?.reason ?? '')
  const name = data.settings.persons.find((p) => p.id === personId)?.name ?? ''
  const valid = amount !== null && amount > 0 && reason.trim().length > 0

  const save = () => {
    if (!valid) return
    const signed = dir === 'extra' ? amount! : -amount!
    dispatch({
      message: `Udligning: ${name} ${dir === 'extra' ? '+' : '−'}${formatKr(amount!)} i ${formatMonthShort(m)}`,
      apply: (d) => addCorrection(d, { id: newId('c'), personId, month: m, amount: signed, reason: reason.trim(), settled: false, createdAt: today }),
    })
    toast('Engangsudligning oprettet')
    onClose()
  }

  return (
    <Modal open onClose={onClose} title="Ny engangsudligning" footer={
      <>
        <Button variant="ghost" onClick={onClose}>Annullér</Button>
        <Button variant="primary" onClick={save} disabled={!valid}>Gem</Button>
      </>
    }>
      <div className="stack">
        <RadioGroup legend="Hvem" value={personId} onChange={setPersonId} options={data.settings.persons.map((p) => ({ value: p.id, label: p.name }))} />
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="field-label">Måned</span>
          <MonthPicker value={m} onChange={setM} />
        </div>
        <RadioGroup legend="Hvad skal ske?" value={dir} onChange={setDir} options={[
          { value: 'extra', label: `${name} overfører ekstra`, description: 'Lægges oven i de faste overførsler den måned' },
          { value: 'less', label: `${name} overfører mindre`, description: 'Trækkes fra de faste overførsler den måned' },
        ]} />
        <MoneyField label="Beløb" value={amount} onChange={setAmount} />
        <TextField label="Årsag" value={reason} onChange={setReason} placeholder="fx Udligning af 2026" />
      </div>
    </Modal>
  )
}
