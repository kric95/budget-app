import { useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { BudgetData, Month, PersonId, Post, Schedule } from '../types'
import { useData } from '../state/DataContext'
import { addPost } from '../state/actions'
import { chargeFactor, postMonthly } from '../engine/budget'
import { previewPostChange, ChangeError, type ChangePreview, type ChangeSplit } from '../engine/changes'
import { activeAnchor, findPool } from '../engine/pools'
import { formatOre, fromOre, toOre } from '../engine/money'
import { formatMonth, formatMonthShort } from '../engine/months'
import { Button, Modal, MonthPicker, MoneyField, RadioGroup, TextField, useToast } from '../ui'

export interface WizardInput {
  postId?: string
  /** Udfyldt nyt månedsbeløb (øre). */
  newMonthly?: number
  from: Month
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

function slug(name: string, data: BudgetData): string {
  const base = name.toLowerCase().normalize('NFKD').replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'udgift'
  let id = base
  for (let i = 2; data.posts.some((p) => p.id === id); i++) id = `${base}-${i}`
  return id
}

/** Ændringsguiden (PLAN.md 10.3 Budget) – også til "+ Ny udgift" når postId mangler. */
export function ChangeWizard({ input, onClose }: { input: WizardInput; onClose: () => void }) {
  const { data, dispatch } = useData()
  const toast = useToast()
  const isNew = !input.postId
  const [step, setStep] = useState(isNew ? 0 : 1)
  const [from, setFrom] = useState(input.from)

  // Trin 0 (ny udgift)
  const cats = [...data.categories].sort((a, b) => a.order - b.order)
  const [name, setName] = useState('')
  const [categoryId, setCategoryId] = useState(cats[0]?.id ?? '')
  const [poolId, setPoolId] = useState(data.pools[0]?.id ?? '')
  const [schedType, setSchedType] = useState<'monthly' | 'months'>('monthly')
  const [schedMonths, setSchedMonths] = useState<number[]>([])
  const [flagMode, setFlagMode] = useState<Post['flagMode']>('exact')

  const draftPost: Post | null = useMemo(() => {
    if (!isNew) return null
    const schedule: Schedule = schedType === 'monthly' ? { type: 'monthly' } : { type: 'months', months: [...schedMonths].sort((a, b) => a - b) }
    return {
      id: slug(name || 'ny', data), name: name.trim(), categoryId, poolId, schedule,
      amounts: [{ from, monthly: 0 }], flagMode, ...(flagMode === 'tolerance' ? { tolerancePct: 5 } : {}),
      archived: false, order: data.posts.filter((p) => p.categoryId === categoryId).length + 1,
    }
  }, [isNew, name, categoryId, poolId, schedType, schedMonths, flagMode, data, from])

  const base = isNew && draftPost ? addPost(data, draftPost) : data
  const post = isNew ? draftPost! : data.posts.find((p) => p.id === input.postId)!
  const factor = chargeFactor(post)

  // Trin 1
  const [per, setPer] = useState<'month' | 'charge'>('month')
  const [amount, setAmount] = useState<number | null>(fromOre(input.newMonthly ?? (isNew ? 0 : postMonthly(post, input.from))) || null)
  const [note, setNote] = useState('')
  const newMonthly = amount === null ? null : per === 'charge' && factor !== 1 ? Math.round(toOre(amount) / factor) : toOre(amount)
  const old = postMonthly(post, from)
  const delta = newMonthly === null ? 0 : newMonthly - old

  // Trin 2
  const [mode, setMode] = useState<'rule' | 'custom'>('rule')
  const [custom, setCustom] = useState<Record<PersonId, number | null>>({})
  const pool = findPool(base, post.poolId)
  const anchor = pool ? activeAnchor(pool, from) : undefined
  const persons = data.settings.persons

  const rulePreview = useMemo(() => {
    if (newMonthly === null) return null
    try { return previewPostChange(base, post.id, newMonthly, from, { mode: 'rule' }) } catch { return null }
  }, [base, post.id, newMonthly, from])
  const personDelta = (p: ChangePreview | null, pid: PersonId) =>
    p ? Object.entries(p.lineDeltas).filter(([l]) => data.transferLines.find((x) => x.id === l)?.personId === pid).reduce((s, [, v]) => s + v, 0) : 0

  const customOre = Object.fromEntries(persons.map((p) => [p.id, toOre(custom[p.id] ?? 0)]))
  const customSum = Object.values(customOre).reduce((s, v) => s + v, 0)
  const split: ChangeSplit = mode === 'rule' ? { mode: 'rule' } : { mode: 'custom', personDeltas: customOre }

  const preview = useMemo(() => {
    if (newMonthly === null) return { ok: false as const, error: 'Skriv et beløb' }
    if (mode === 'custom' && customSum !== delta) return { ok: false as const, error: '' }
    try { return { ok: true as const, p: previewPostChange(base, post.id, newMonthly, from, split) } }
    catch (e) { return { ok: false as const, error: e instanceof ChangeError ? e.message : 'Ændringen kunne ikke beregnes' } }
  }, [base, post.id, newMonthly, from, mode, JSON.stringify(customOre), delta, customSum])

  const lineName = (id: string) => {
    const l = data.transferLines.find((x) => x.id === id)!
    return `${persons.find((p) => p.id === l.personId)?.name} – ${l.name}`
  }

  const save = () => {
    if (!preview.ok || newMonthly === null) return
    const postId = post.id
    const draft = draftPost
    dispatch({
      message: isNew
        ? `Budget: ny udgift ${post.name} ${formatOre(newMonthly)}/md. fra ${formatMonthShort(from)}`
        : `Budget: ${post.name} ${formatOre(old, { noUnit: true })} → ${formatOre(newMonthly)}/md. fra ${formatMonthShort(from)}`,
      apply: (d) => {
        const start = draft ? addPost(d, draft) : d
        const nd = previewPostChange(start, postId, newMonthly, from, split).newData
        if (note.trim()) {
          const v = nd.posts.find((p) => p.id === postId)!.amounts.find((a) => a.from === from)
          if (v) v.note = note.trim()
        }
        return nd
      },
    })
    const changed = preview.p.lines.some((l) => l.after !== l.bankNow)
    toast(changed
      ? 'Budgettet er opdateret. Næste skridt: Overblik → trin 4 "Overførsler" viser, hvilken fast overførsel der skal rettes i netbanken.'
      : 'Budgettet er opdateret. Overførslerne passer stadig – der er ikke mere at gøre.')
    onClose()
  }

  const step0Valid = name.trim().length > 0 && (schedType === 'monthly' || schedMonths.length > 0)
  const shareText = anchor
    ? persons.map((p) => `${p.name} ${Math.round((anchor.changeShares[p.id] ?? 0) * 100)} %`).join(' · ')
    : ''
  const deltaText = `${delta >= 0 ? '+' : '−'}${formatOre(Math.abs(delta), { noUnit: true })} kr./md`
  const sumMsg = customSum === delta ? 'OK' : customSum < delta ? `Mangler ${formatOre(delta - customSum)}` : `${formatOre(customSum - delta)} for meget`

  const title = isNew ? 'Ny udgift' : `Ændr beløb: ${post.name}`
  const steps = isNew ? ['Udgift', 'Beløb', 'Hvem betaler', 'Overførsler'] : ['Beløb', 'Hvem betaler', 'Overførsler']

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          {step > (isNew ? 0 : 1) && <Button variant="ghost" onClick={() => setStep(step - 1)}>Tilbage</Button>}
          <div className="spacer" />
          {step === 0 && <Button variant="primary" disabled={!step0Valid} onClick={() => setStep(1)}>Næste</Button>}
          {step === 1 && <Button variant="primary" disabled={newMonthly === null || (!isNew && delta === 0)} onClick={() => setStep(2)}>Næste</Button>}
          {step === 2 && <Button variant="primary" disabled={!preview.ok} onClick={() => setStep(3)}>Næste</Button>}
          {step === 3 && <Button variant="primary" disabled={!preview.ok} onClick={save}>Gem ændring</Button>}
        </>
      }
    >
      <ol className="wizard-steps" aria-label="Trin">
        {steps.map((s, i) => <li key={s} aria-current={i === step - (isNew ? 0 : 1) ? 'step' : undefined}>{s}</li>)}
      </ol>

      {step === 0 && (
        <div className="stack">
          <TextField label="Navn" value={name} onChange={setName} autoFocus placeholder="fx Vægtafgift" />
          <div className="two-col">
            <label className="field"><span className="field-label">Kategori</span>
              <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="field"><span className="field-label">Fordeling</span>
              <select className="input" value={poolId} onChange={(e) => setPoolId(e.target.value)}>
                {data.pools.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </div>
          <RadioGroup legend="Trækkes" value={schedType} onChange={setSchedType} options={[
            { value: 'monthly', label: 'Hver måned' },
            { value: 'months', label: 'Bestemte måneder', description: 'fx kvartalsvis eller årligt' },
          ]} />
          {schedType === 'months' && (
            <div className="month-checks" role="group" aria-label="Trækmåneder">
              {MONTHS.map((m, i) => (
                <label key={m} className="check">
                  <input type="checkbox" checked={schedMonths.includes(i + 1)} onChange={(e) => setSchedMonths((xs) => (e.target.checked ? [...xs, i + 1] : xs.filter((x) => x !== i + 1)))} />
                  <span>{m}</span>
                </label>
              ))}
            </div>
          )}
          <label className="field"><span className="field-label">Advarsler</span>
            <select className="input" value={flagMode} onChange={(e) => setFlagMode(e.target.value as Post['flagMode'])}>
              <option value="exact">Præcist beløb – advar ved afvigelse</option>
              <option value="tolerance">Med tolerance (±5 %)</option>
              <option value="none">Varierer – ingen advarsler</option>
            </select>
          </label>
        </div>
      )}

      {step === 1 && (
        <div className="stack">
          <p className="muted">Hvad ændrer sig?{!isNew && <> Nu: <strong className="num">{formatOre(old)}/md.</strong>{factor !== 1 && ` (${formatOre(Math.round(old * factor))} pr. træk)`}</>}</p>
          {factor !== 1 && (
            <RadioGroup legend="Beløbet er" value={per} onChange={setPer} options={[
              { value: 'month', label: 'pr. måned' },
              { value: 'charge', label: `pr. træk (${factor} mdr.)`, description: 'deles automatisk ud på månederne' },
            ]} />
          )}
          <MoneyField label={per === 'charge' && factor !== 1 ? 'Nyt beløb pr. træk' : 'Nyt beløb pr. måned'} value={amount} onChange={setAmount} autoFocus />
          {per === 'charge' && factor !== 1 && newMonthly !== null && <p className="small muted">= {formatOre(newMonthly)} pr. måned</p>}
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="field-label">Gælder fra</span>
            <MonthPicker value={from} onChange={setFrom} />
          </div>
          <TextField label="Note (valgfri)" value={note} onChange={setNote} placeholder="fx Prisstigning fra Netflix" />
          {rulePreview?.laterVersionFrom && (
            <div className="alert alert-warning"><AlertTriangle aria-hidden />Der er en senere ændring fra {formatMonthShort(rulePreview.laterVersionFrom)}, som bevares.</div>
          )}
          {!isNew && newMonthly !== null && delta === 0 && <p className="small muted">Beløbet er det samme som nu.</p>}
        </div>
      )}

      {step === 2 && (
        <div className="stack">
          <p>
            <strong>{deltaText}</strong> fordeles efter aftalen for <strong>{pool?.name}</strong>{anchor ? `: ${shareText}` : ''}.
          </p>
          <RadioGroup legend="Hvem betaler ændringen?" value={mode} onChange={(v) => {
            setMode(v)
            if (v === 'custom') setCustom(Object.fromEntries(persons.map((p) => [p.id, fromOre(personDelta(rulePreview, p.id))])))
          }} options={[
            {
              value: 'rule', label: 'Følg aftalen',
              description: rulePreview ? persons.map((p) => `${p.name} ${formatOre(personDelta(rulePreview, p.id), { sign: true })}`).join(' · ') : 'Ingen aftale for denne måned',
            },
            { value: 'custom', label: 'Anden fordeling', description: 'Opretter en ny aftale fra denne måned' },
          ]} />
          {mode === 'custom' && (
            <div className="stack-sm">
              <div className="two-col">
                {persons.map((p) => (
                  <MoneyField key={p.id} label={`${p.name} betaler`} allowNegative value={custom[p.id] ?? null} onChange={(v) => setCustom((c) => ({ ...c, [p.id]: v }))} />
                ))}
              </div>
              <div className={customSum === delta ? 'alert alert-ok' : 'alert alert-warning'} role="status">{sumMsg}</div>
            </div>
          )}
          {!preview.ok && preview.error && <div className="alert alert-error">{preview.error}</div>}
        </div>
      )}

      {step === 3 && preview.ok && (
        <div className="stack">
          <p className="muted">Det betyder for overførslerne fra {formatMonth(from)}:</p>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Overførsel</th><th className="r">Nu</th><th className="r">Ny</th><th className="r">Sat op i banken</th></tr></thead>
              <tbody>
                {preview.p.lines.filter((l) => l.before || l.after || l.bankNow).map((l) => (
                  <tr key={l.lineId} className={l.after !== l.before ? 'changed' : undefined}>
                    <td>{lineName(l.lineId)}</td>
                    <td className="r">{formatOre(l.before)}</td>
                    <td className="r"><strong>{formatOre(l.after)}</strong></td>
                    <td className="r">{formatOre(l.bankNow)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">Når du gemmer, kommer der en opgave på overblikket om at rette overførslerne i banken.</p>
        </div>
      )}
    </Modal>
  )
}
