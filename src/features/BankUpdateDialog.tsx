import { useState } from 'react'
import type { Month } from '../types'
import { useData } from '../state/DataContext'
import { addBankVersion } from '../state/actions'
import { bankAmount } from '../engine/transfers'
import { formatKr, formatOre, fromOre } from '../engine/money'
import { formatMonthShort } from '../engine/months'
import { Button, Modal, MonthPicker, MoneyField, TextField, useToast } from '../ui'

export interface BankUpdateInput { lineId: string; amount: number; from: Month }

/** "Rettet i banken": registrér det nye beløb, der er sat op. */
export function BankUpdateDialog({ input, onClose }: { input: BankUpdateInput; onClose: () => void }) {
  const { data, dispatch } = useData()
  const toast = useToast()
  const line = data.transferLines.find((l) => l.id === input.lineId)!
  const who = data.settings.persons.find((p) => p.id === line.personId)?.name ?? ''
  const [amount, setAmount] = useState<number | null>(fromOre(input.amount))
  const [from, setFrom] = useState(input.from)
  const [note, setNote] = useState('')
  const now = bankAmount(line, from)

  const save = () => {
    if (amount === null) return
    dispatch({
      message: `Overførsel: ${who} – ${line.name} ${formatKr(amount)} fra ${formatMonthShort(from)}`,
      apply: (d) => addBankVersion(d, line.id, from, amount, note.trim() || undefined),
    })
    toast(`Registreret: ${who} – ${line.name} er nu ${formatKr(amount)} fra ${formatMonthShort(from)}. Passer det med budgettet, forsvinder opgaven fra Overblik.`)
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={`Registrér nyt beløb: ${who} – ${line.name}`} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Annullér</Button>
        <Button variant="primary" onClick={save} disabled={amount === null}>Gem</Button>
      </>
    }>
      <div className="stack">
        <p className="small muted">Ret først den faste overførsel i netbanken. Registrér derefter det nye beløb her, så appen ved, hvad der er sat op.</p>
        <MoneyField label="Hvilket beløb er sat op i banken nu?" value={amount} onChange={setAmount} autoFocus hint={`Hidtil registreret: ${formatOre(now)}`} />
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="field-label">Fra måned</span>
          <MonthPicker value={from} onChange={setFrom} />
        </div>
        <TextField label="Note (valgfri)" value={note} onChange={setNote} />
      </div>
    </Modal>
  )
}
