import { useEffect, useMemo, useState } from 'react'
import { ArrowDownLeft, Ban, Scissors, Undo2 } from 'lucide-react'
import type { Allocation, BudgetData, Rule, RuleTarget, Transaction } from '../types'
import { applyTarget, confirmRuleFor, proposeRule, suggestToken, suggestions, transferMonth, type Suggestion } from '../engine/matching'
import { formatKr, formatOre } from '../engine/money'
import { monthOf } from '../engine/months'
import { Button, Checkbox, Combobox, Dot, MonthPicker, MoneyField, TextField } from '../ui'
import { allocationLabel } from './AllocationChip'
import { lineOptions, payoutOptions, postOptions } from './postOptions'
import { SplitEditor } from './SplitEditor'

export interface CategorizeResult {
  allocations: Allocation[]
  rule?: Rule
  /** Kort tekst til commit-besked og bekræftelse. */
  label: string
  /** Hvis en ny regel deler tekst med en eksisterende: forklaring. */
  note?: string
  /** Brugerens note om posteringen. */
  txNote?: string
}

interface Props {
  data: BudgetData
  tx: Transaction
  today: string
  onDone: (r: CategorizeResult) => void
  /** Tastatur 1/2/3 vælger forslag (kun i indbakken). */
  hotkeys?: boolean
}

type Mode = null | 'other' | 'in' | 'refund' | 'payout'

export function CategorizePanel({ data, tx, today, onDone, hotkeys }: Props) {
  const out = tx.amount < 0
  const defaultMonth = out ? monthOf(tx.date) : transferMonth(data, tx.date)
  const [month, setMonth] = useState(defaultMonth)
  const [mode, setMode] = useState<Mode>(null)
  const [splitOpen, setSplitOpen] = useState(false)
  const [splitInitial, setSplitInitial] = useState<Extract<RuleTarget, { kind: 'split' }> | undefined>()
  const [remember, setRemember] = useState(true)
  const [customize, setCustomize] = useState(false)
  const [token, setToken] = useState(() => suggestToken(tx.text))
  const [min, setMin] = useState<number | null>(null)
  const [max, setMax] = useState<number | null>(null)
  const [txNote, setTxNote] = useState(tx.note ?? '')
  /** Valgt, men endnu ikke godkendt. Forslag fra en regel (posteringen har allerede en opdeling) vises som udgangspunkt. */
  const fromRule = (): { allocations: Allocation[]; target: RuleTarget | null; label: string; forceRule?: boolean } | null =>
    tx.status === 'needs-review' && tx.allocations.length > 0
      ? { allocations: tx.allocations, target: null, label: tx.allocations.length > 1 ? `opdelt på ${tx.allocations.length}` : allocationLabel(data, tx.allocations[0]).label }
      : null
  const [pending, setPending] = useState(fromRule)
  const ruleHint = useMemo(() => confirmRuleFor(data, tx), [data, tx])

  // Nulstil når posteringen skifter (indbakken viser én ad gangen)
  useEffect(() => {
    setMonth(out ? monthOf(tx.date) : transferMonth(data, tx.date))
    setMode(null)
    setRemember(true)
    setCustomize(false)
    setToken(suggestToken(tx.text))
    setMin(null)
    setMax(null)
    setTxNote(tx.note ?? '')
    setPending(fromRule())
  }, [tx.id])

  const sugg = useMemo(() => suggestions(data, tx), [data, tx])

  const buildRule = (target: RuleTarget, force = false): { rule?: Rule; note?: string } => {
    if ((!remember && !force) || !token.trim()) return {}
    const p = proposeRule(data, tx, target, today, token.trim())
    const rule = p.rule
    if (customize && (min !== null || max !== null)) {
      rule.match = { ...rule.match, amountMin: min ?? undefined, amountMax: max ?? undefined }
      if (rule.match.amountMin === undefined) delete rule.match.amountMin
      if (rule.match.amountMax === undefined) delete rule.match.amountMax
    }
    let note: string | undefined
    if (p.conflictsWith && rule.match.amountMin !== undefined) {
      const other = allocationLabel(data, applyTarget(data, p.conflictsWith.target, tx)?.[0] ?? { kind: 'ignore', amount: 0, month })
      note = `Samme tekst bruges til ${other.label} – skelner på beløb: ${formatKr(rule.match.amountMin, { noUnit: true })}–${formatKr(rule.match.amountMax ?? 0)}`
    }
    return { rule, note }
  }

  /** Et valg vælges kun – det gemmes først ved "Godkend". */
  const finish = (allocations: Allocation[], target: RuleTarget | null, forceRule = false) => {
    const label = allocations.length > 1 ? `opdelt på ${allocations.length}` : allocationLabel(data, allocations[0]).label
    setPending({ allocations, target, label, forceRule })
    setMode(null)
  }

  const confirm = () => {
    if (!pending) return
    // Måneden kan være ændret efter valget (engangsudligninger beholder deres egen måned)
    const allocations = pending.allocations.map((a) => (a.kind === 'correction' ? a : { ...a, month }))
    const { rule, note } = pending.target ? buildRule(pending.target, pending.forceRule) : {}
    onDone({ allocations, rule, label: pending.label, note, txNote: txNote.trim() || undefined })
    setPending(null)
  }

  const choosePost = (postId: string, refund = false) =>
    finish([{ kind: 'post', postId, amount: tx.amount, month }], refund ? null : { kind: 'post', postId })
  const chooseLine = (lineId: string) =>
    finish([{ kind: 'transferLine', lineId, amount: tx.amount, month }], { kind: 'transferLine', lineId })
  const chooseCorrection = (correctionId: string, m = month) =>
    finish([{ kind: 'correction', correctionId, amount: tx.amount, month: m }], null)
  const chooseIgnore = () => finish([{ kind: 'ignore', amount: tx.amount, month }], { kind: 'ignore' })

  const applySuggestion = (s: Suggestion) => {
    if (s.kind === 'post') return choosePost(s.postId)
    if (s.kind === 'transferLine') return chooseLine(s.lineId)
    if (s.kind === 'correction') return chooseCorrection(s.correctionId, s.month)
    if (s.rule.target.kind === 'split') {
      setSplitInitial(s.rule.target)
      setSplitOpen(true)
    }
  }

  useEffect(() => {
    if (!hotkeys) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      if (el instanceof Element && el.closest('input, textarea, select, button, [role="dialog"]')) return
      if (e.key === 'Enter' && pending) {
        e.preventDefault()
        return confirm()
      }
      const i = Number(e.key) - 1
      if (!pending && i >= 0 && i < sugg.length) {
        e.preventDefault()
        applySuggestion(sugg[i])
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const suggestionView = (s: Suggestion) => {
    if (s.kind === 'split') {
      const t = s.rule.target as Extract<RuleTarget, { kind: 'split' }>
      return { title: 'Del op som sidst', sub: `${t.parts.length + 1} udgifter`, color: undefined }
    }
    const a: Allocation =
      s.kind === 'post' ? { kind: 'post', postId: s.postId, amount: 0, month: s.month }
        : s.kind === 'transferLine' ? { kind: 'transferLine', lineId: s.lineId, amount: 0, month: s.month }
          : { kind: 'correction', correctionId: s.correctionId, amount: 0, month: s.month }
    const l = allocationLabel(data, a)
    const sub = s.expected > 0 ? `${s.kind === 'transferLine' ? 'sat op' : 'forventet'} ${formatOre(s.expected)}` : ''
    return { title: l.label, sub, color: l.color }
  }

  return (
    <div className="stack">
      <TextField
        label="Note (valgfri)"
        value={txNote}
        onChange={setTxNote}
        placeholder="fx Tilbagebetaling af for meget betalt forsikring på den gamle bil"
        hint="Hvad dækker posteringen over? Noten gemmes, når du godkender."
      />
      {pending && (
        <div className="pending-choice" role="status">
          <div className="pc-label">{ruleHint && pending.allocations === tx.allocations ? 'Forslag fra regel' : 'Dit valg'}</div>
          {ruleHint?.hint && pending.allocations === tx.allocations && <div className="alert alert-info small" style={{ padding: '6px 10px' }}>{ruleHint.hint}</div>}
          <div className="pc-items">
            {pending.allocations.map((a, i) => {
              const l = allocationLabel(data, a)
              return (
                <span key={i} className="row" style={{ gap: 8 }}>
                  {l.color && <Dot color={l.color} />}
                  <strong>{l.label}</strong>
                  {pending.allocations.length > 1 && <span className="num muted">{formatKr(a.amount)}</span>}
                </span>
              )
            })}
          </div>
          <div className="row">
            <Button variant="primary" onClick={confirm}>Godkend</Button>
            {pending.allocations.length > 1 && pending.allocations.every((a) => a.kind === 'post') && (
              <Button variant="secondary" onClick={() => {
                const posts = pending.allocations as Extract<Allocation, { kind: 'post' }>[]
                setSplitInitial({ kind: 'split', parts: posts.slice(0, -1).map((a) => ({ postId: a.postId, amount: Math.abs(a.amount) })), remainderPostId: posts.at(-1)!.postId })
                setSplitOpen(true)
              }}>Ret opdeling…</Button>
            )}
            <Button variant="ghost" onClick={() => setPending(null)}>Vælg om</Button>
            {hotkeys && <span className="small muted">eller tryk Enter</span>}
          </div>
        </div>
      )}
      {!pending && sugg.length > 0 && (
        <div className="suggestions">
          {sugg.map((s, i) => {
            const v = suggestionView(s)
            return (
              <button key={i} type="button" className="suggestion" onClick={() => applySuggestion(s)}>
                <span className="kbd" aria-hidden>{i + 1}</span>
                {v.color && <Dot color={v.color} />}
                <span className="s-title">{v.title}</span>
                {v.sub && <span className="s-sub num">{v.sub}</span>}
              </button>
            )
          })}
        </div>
      )}

      {!pending && <div className="choice-row">
        <Button size="sm" variant={mode === 'other' ? 'primary' : 'secondary'} onClick={() => setMode(mode === 'other' ? null : 'other')}>
          {out ? 'Vælg anden udgift…' : 'Vælg udgift…'}
        </Button>
        <Button size="sm" icon={<Scissors size={14} />} onClick={() => { setSplitInitial(undefined); setSplitOpen(true) }}>Del op på flere udgifter</Button>
        {!out && (
          <>
            <Button size="sm" variant={mode === 'in' ? 'primary' : 'secondary'} icon={<ArrowDownLeft size={14} />} onClick={() => setMode(mode === 'in' ? null : 'in')}>Indbetaling fra…</Button>
            <Button size="sm" variant={mode === 'refund' ? 'primary' : 'secondary'} icon={<Undo2 size={14} />} onClick={() => setMode(mode === 'refund' ? null : 'refund')}>Tilbagebetaling på udgift…</Button>
          </>
        )}
        {out && (
          <Button size="sm" variant={mode === 'payout' ? 'primary' : 'secondary'} icon={<ArrowDownLeft size={14} style={{ transform: 'rotate(180deg)' }} />} onClick={() => setMode(mode === 'payout' ? null : 'payout')}>
            Udbetaling til…
          </Button>
        )}
        <Button size="sm" variant="ghost" icon={<Ban size={14} />} onClick={chooseIgnore}>Ignorér (fx intern flytning)</Button>
      </div>}

      {!pending && (mode === 'other' || mode === 'refund') && (
        <Combobox
          label={mode === 'refund' ? 'Tilbagebetaling på hvilken udgift?' : 'Udgift'}
          options={postOptions(data)}
          value={null}
          onChange={(id) => choosePost(id, mode === 'refund')}
          placeholder="Søg efter udgift…"
        />
      )}
      {!pending && mode === 'payout' && (
        payoutOptions(data).length > 0 ? (
          <Combobox label="Hvilken udbetaling?" options={payoutOptions(data)} value={null} onChange={(id) => chooseCorrection(id, data.corrections.find((c) => c.id === id)?.month ?? month)} placeholder="Søg…" />
        ) : (
          <p className="small muted">
            Der er ingen åbne udbetalinger. Opret den under Overførsler → Ny udligning → "får penge udbetalt", eller vælg "Ignorér" med en note,
            hvis det fx er et gammelt grundbeløb, der trækkes ud.
          </p>
        )
      )}
      {!pending && mode === 'in' && (
        <Combobox
          label="Indbetaling fra"
          options={lineOptions(data)}
          value={null}
          onChange={(v) => (v.startsWith('line:') ? chooseLine(v.slice(5)) : chooseCorrection(v.slice(5)))}
          placeholder="Søg efter overførsel…"
        />
      )}

      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="field-label">Tæller i måned</span>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      <div className="remember">
        <Checkbox checked={remember} onChange={setRemember}>
          Husk: brug altid dette for <strong>"{token || '…'}"</strong>
        </Checkbox>
        {remember && (
          <button type="button" className="link-btn" onClick={() => setCustomize((v) => !v)}>
            {customize ? 'Skjul' : 'Tilpas regel'}
          </button>
        )}
        {remember && customize && (
          <div className="rule-fields">
            <TextField label="Teksten skal indeholde" value={token} onChange={setToken} spellCheck={false} />
            <div className="two-col">
              <MoneyField label="Beløb fra (valgfrit)" value={min} onChange={setMin} />
              <MoneyField label="Beløb til (valgfrit)" value={max} onChange={setMax} />
            </div>
            <p className="small muted">Uden beløbsinterval gælder reglen for alle beløb. Deler teksten en eksisterende regel, foreslås automatisk ±25 %.</p>
          </div>
        )}
      </div>

      {splitOpen && (
        <SplitEditor
          open
          onClose={() => setSplitOpen(false)}
          data={data}
          amount={tx.amount}
          month={month}
          initial={splitInitial}
          onSave={(allocs, template) => {
            setSplitOpen(false)
            finish(allocs, template, template !== null)
          }}
        />
      )}
    </div>
  )
}
