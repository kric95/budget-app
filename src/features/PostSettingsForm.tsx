import { useState } from 'react'
import type { Post, Schedule } from '../types'
import { useData } from '../state/DataContext'
import { updatePost } from '../state/actions'
import { postMonthly } from '../engine/budget'
import { monthOf } from '../engine/months'
import { getToday } from '../engine/today'
import { Button, Checkbox, TextField, useToast } from '../ui'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

/** Rediger navn, kategori, trækmønster, advarsler og ophør. Beløb ændres via ændringsguiden. */
export function PostSettingsForm({ post, onDone }: { post: Post; onDone: () => void }) {
  const { data, dispatch } = useData()
  const toast = useToast()
  const [name, setName] = useState(post.name)
  const [categoryId, setCategoryId] = useState(post.categoryId)
  const [schedType, setSchedType] = useState(post.schedule.type)
  const [months, setMonths] = useState<number[]>(post.schedule.type === 'months' ? post.schedule.months : [])
  const [flagMode, setFlagMode] = useState(post.flagMode)
  const [tol, setTol] = useState(String(post.tolerancePct ?? 5))
  const [archived, setArchived] = useState(post.archived)
  const zeroNow = postMonthly(post, monthOf(getToday())) === 0 && post.amounts.every((v) => v.from <= monthOf(getToday()) || v.monthly === 0)
  const tolNum = Number(tol.replace(',', '.'))
  const valid = name.trim() && (schedType === 'monthly' || months.length > 0) && (flagMode !== 'tolerance' || (tolNum > 0 && tolNum < 100))

  const save = () => {
    if (!valid) return
    const schedule: Schedule = schedType === 'monthly' ? { type: 'monthly' } : { type: 'months', months: [...months].sort((a, b) => a - b) }
    const patch: Partial<Post> = { name: name.trim(), categoryId, schedule, flagMode, archived }
    if (flagMode === 'tolerance') patch.tolerancePct = tolNum
    dispatch({
      message: `Udgift: ${post.name} – indstillinger${archived !== post.archived ? (archived ? ' (ophørt)' : ' (genaktiveret)') : ''}`,
      apply: (d) => {
        const nd = updatePost(d, post.id, patch)
        if (flagMode !== 'tolerance') nd.posts = nd.posts.map((p) => (p.id === post.id ? (({ tolerancePct: _t, ...rest }) => rest)(p) : p))
        return nd
      },
    })
    toast('Indstillinger gemt')
    onDone()
  }

  return (
    <div className="stack">
      <TextField label="Navn" value={name} onChange={setName} />
      <label className="field"><span className="field-label">Kategori</span>
        <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {[...data.categories].sort((a, b) => a.order - b.order).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="field"><span className="field-label">Trækkes</span>
        <select className="input" value={schedType} onChange={(e) => setSchedType(e.target.value as Schedule['type'])}>
          <option value="monthly">Hver måned</option>
          <option value="months">Bestemte måneder</option>
        </select>
      </label>
      {(schedType !== post.schedule.type || (schedType === 'months' && JSON.stringify([...months].sort((a, b) => a - b)) !== JSON.stringify(post.schedule.type === 'months' ? post.schedule.months : []))) && (
        <p className="small" style={{ color: 'var(--warning-text)' }}>
          Trækmønsteret gælder for hele udgiftens historik. Skifter betalingen fra en bestemt måned (fx et omlagt lån), så brug i stedet "Ny betalingsaftale…" øverst i panelet.
        </p>
      )}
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
      <label className="field"><span className="field-label">Advarsler</span>
        <select className="input" value={flagMode} onChange={(e) => setFlagMode(e.target.value as Post['flagMode'])}>
          <option value="exact">Præcist beløb – advar ved afvigelse over {data.settings.exactToleranceKr} kr.</option>
          <option value="tolerance">Med tolerance</option>
          <option value="none">Varierer – ingen advarsler</option>
        </select>
      </label>
      {flagMode === 'tolerance' && <TextField label="Tolerance (%)" value={tol} onChange={setTol} inputMode="decimal" />}
      <div className="stack-sm">
        <Checkbox checked={archived} onChange={setArchived}>Udgiften er ophørt</Checkbox>
        {archived && !post.archived && !zeroNow && (
          <p className="small" style={{ color: 'var(--warning-text)' }}>
            Sæt først beløbet til 0 fra den måned, den stopper (Ændr beløb) – ellers indgår den stadig i budgettet.
          </p>
        )}
      </div>
      <p className="small muted">Fordelingen kan ikke ændres her, da det ville ændre de gamle aftaler.</p>
      <div className="row">
        <Button variant="primary" onClick={save} disabled={!valid}>Gem indstillinger</Button>
        <Button variant="ghost" onClick={onDone}>Annullér</Button>
      </div>
    </div>
  )
}
