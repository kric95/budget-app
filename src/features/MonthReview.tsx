import { useMemo, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Inbox as InboxIcon, Undo2, Upload } from 'lucide-react'
import type { BudgetData, Month } from '../types'
import { useData } from '../state/DataContext'
import { useSelectedMonth, useToday } from '../state/useDerived'
import { addCorrection, dismissFlag, undismissFlag } from '../state/actions'
import { navigate } from '../router/hashRouter'
import { reviewMonth, type FixedPayment, type TransferIssue, type VariableCost } from '../engine/review'
import { explainExpectedTransfer } from '../engine/pools'
import { previewPostChange } from '../engine/changes'
import { formatOre, fromOre } from '../engine/money'
import { addMonths, formatDate, formatMonth, formatMonthShort, monthName } from '../engine/months'
import { newId } from '../engine/ids'
import { possessive } from '../engine/flags'
import { ActionCard, Button, Card, Dot, InfoTip, useToast, type GlossaryTerm } from '../ui'
import { useDialogs } from './Dialogs'

const kr = (o: number) => formatOre(o)
const signed = (o: number) => formatOre(o, { sign: true })

function Step({ n, title, term, done, status, children }: {
  n: number
  title: string
  term?: GlossaryTerm
  done: boolean
  status: string
  children: ReactNode
}) {
  return (
    <Card className={`review-step${done ? ' done' : ''}`}>
      <div className="review-head">
        <span className="step-no" aria-hidden>{done ? <Check size={16} /> : n}</span>
        <h3>{title}{term && <InfoTip term={term} />}</h3>
        <span className={`chip ${done ? 'chip-ok' : 'chip-warning'}`}>{status}</span>
      </div>
      <div className="review-body">{children}</div>
    </Card>
  )
}

export function MonthReview({ month }: { month: Month }) {
  const { data, dispatch, connection } = useData()
  const today = useToday()
  const toast = useToast()
  const { setMonth } = useSelectedMonth()
  const { openWizard, openBankUpdate, runFlagAction } = useDialogs()
  const viewer = { role: connection.role, personId: connection.personId }
  const r = useMemo(() => reviewMonth(data, month, today, viewer), [data, month, today, viewer.role, viewer.personId]) // eslint-disable-line
  const prevPending = useMemo(() => reviewMonth(data, addMonths(month, -1), today, viewer).pending, [data, month, today]) // eslint-disable-line
  const [showUnchanged, setShowUnchanged] = useState(false)
  const person = (id: string) => data.settings.persons.find((p) => p.id === id)?.name ?? id

  const seen = (key: string, what: string) => {
    dispatch({ message: `Gennemgang: ${what} set`, apply: (d) => dismissFlag(d, key) })
    toast(`Markeret som set: ${what}. Intet er ændret.`)
  }
  const unsee = (key: string, what: string) => dispatch({ message: `Gennemgang: ${what} – fortrudt`, apply: (d) => undismissFlag(d, key) })

  const steps = [
    r.pending.step1 === 0,
    r.pending.fixed === 0,
    r.pending.variable === 0,
    r.pending.transfers === 0,
  ]
  const doneCount = steps.filter(Boolean).length + (r.other.length === 0 || r.pending.other === 0 ? 1 : 0)
  const totalSteps = 5

  const changed = r.fixed.filter((f) => f.status !== 'unchanged')
  const unchanged = r.fixed.filter((f) => f.status === 'unchanged')

  return (
    <section className="stack" aria-labelledby="review-title">
      <div className="review-top">
        <div>
          <h2 id="review-title" style={{ fontSize: 20 }}>Månedens gennemgang – {formatMonth(month)}</h2>
          <p className="muted small">
            {r.pending.total === 0
              ? 'Alt er gennemgået. Der er intet, du skal gøre lige nu.'
              : `${doneCount} af ${totalSteps} trin er klaret. Arbejd oppefra og ned.`}
          </p>
        </div>
        <div className="review-progress" aria-hidden>
          {Array.from({ length: totalSteps }, (_, i) => <span key={i} className={i < doneCount ? 'on' : undefined} />)}
        </div>
      </div>
      {prevPending.total > 0 && (
        <div className="alert alert-info">
          <span style={{ flex: 1 }}>{formatMonth(addMonths(month, -1))} har {prevPending.total} ting, der ikke er gennemgået.</span>
          <Button size="sm" onClick={() => setMonth(addMonths(month, -1))}>Gå til {monthName(addMonths(month, -1))}</Button>
        </div>
      )}

      {/* 1. Posteringer */}
      <Step n={1} title="Hent og kategorisér posteringer" done={steps[0]} status={steps[0] ? 'Klaret' : `${r.pending.step1} at gøre`}>
        <div className="review-line">
          {r.import.needed ? (
            <>
              <span>{r.import.lastTxDate ? `Seneste postering er fra ${formatDate(r.import.lastTxDate, true)}. Hent de nye fra Nordea.` : 'Der er ikke importeret noget endnu.'}</span>
              <Button size="sm" variant="primary" icon={<Upload size={14} />} onClick={() => navigate('/import')}>Importér CSV</Button>
            </>
          ) : (
            <span className="ok-text"><Check size={16} /> Importeret {formatDate(r.import.lastImportAt!.slice(0, 10))} – posteringer til og med {formatDate(r.import.lastTxDate ?? r.import.lastImportAt!.slice(0, 10))}</span>
          )}
        </div>
        <div className="review-line">
          {r.inbox > 0 ? (
            <>
              <span>{r.inbox === 1 ? '1 postering mangler kategori.' : `${r.inbox} posteringer mangler kategori.`}</span>
              <Button size="sm" variant="primary" icon={<InboxIcon size={14} />} onClick={() => navigate('/indbakke')}>Gå til indbakken</Button>
            </>
          ) : (
            <span className="ok-text"><Check size={16} /> Alle posteringer har en kategori</span>
          )}
        </div>
      </Step>

      {/* 2. Faste betalinger */}
      <Step n={2} title="Faste betalinger" term="Faste betalinger" done={steps[1]} status={steps[1] ? 'Gennemgået' : `${r.pending.fixed} at se på`}>
        {r.fixed.length === 0 ? (
          <p className="muted">Ingen faste betalinger er trukket i {monthName(month)} endnu.</p>
        ) : (
          <>
            <p className="small muted">Sammenlignet med sidste betaling og budgettet. Er en ændring forventet, så tryk <b>✓ Set</b> – så ændres intet.</p>
            {changed.length === 0 && <p className="ok-text"><Check size={16} /> Ingen ændringer – alle {r.fixed.length} betalinger er som sidst og passer med budgettet.</p>}
            {changed.map((f) => (
              <FixedRow key={f.key} f={f} data={data} onSeen={() => seen(f.key, f.post.name)} onUnsee={() => unsee(f.key, f.post.name)}
                onUpdate={() => openWizard({ postId: f.post.id, newMonthly: f.suggestedMonthly, from: f.month })} />
            ))}
            {unchanged.length > 0 && changed.length > 0 && (
              <button type="button" className="link-btn" onClick={() => setShowUnchanged((v) => !v)}>
                <ChevronDown size={14} style={{ transform: showUnchanged ? 'rotate(180deg)' : undefined, verticalAlign: 'middle' }} /> {showUnchanged ? 'Skjul' : 'Vis'} {unchanged.length} uændrede
              </button>
            )}
            {(showUnchanged || changed.length === 0) && unchanged.length > 0 && (
              <div className="unchanged-list">
                {unchanged.map((f) => (
                  <span key={f.key} className="small"><Check size={12} className="ok-icon" /> {f.post.name} <span className="num muted">{kr(f.paid)}</span></span>
                ))}
              </div>
            )}
          </>
        )}
      </Step>

      {/* 3. Variable udgifter */}
      <Step n={3} title="Variable udgifter" term="Variable udgifter" done={steps[2]} status={steps[2] ? 'Gennemgået' : `${r.pending.variable} over budget`}>
        {r.variable.length === 0 ? (
          <p className="muted">Ingen variable udgifter er trukket i {monthName(month)} endnu.</p>
        ) : (
          r.variable.map((v) => (
            <VariableRow key={v.key} v={v} person={person}
              onCreate={() => {
                const reason = `Ekstra ${v.post.name} i ${formatMonth(v.month)}: trukket ${kr(v.paid)}, budget ${kr(v.budget)}`
                dispatch({
                  message: `Udligning: ${v.post.name} overforbrug ${formatMonthShort(v.month)} → ${formatMonthShort(v.correctionMonth)}`,
                  apply: (d) => {
                    let nd = d
                    for (const [pid, ore] of Object.entries(v.perPerson))
                      nd = addCorrection(nd, { id: newId('c'), personId: pid, month: v.correctionMonth, amount: fromOre(ore), reason, settled: false, createdAt: today })
                    return dismissFlag(nd, v.key)
                  },
                })
                const who = Object.entries(v.perPerson).map(([pid, o]) => `${person(pid)} ${kr(o)}`).join(' og ')
                toast(`Engangsbeløb oprettet: ${who} ekstra i ${monthName(v.correctionMonth)}. Det står under "Andet at tjekke", og du markerer det som afregnet, når det er overført.`)
              }}
              onSeen={() => seen(v.key, `${v.post.name} (intet engangsbeløb)`)}
              onUnsee={() => unsee(v.key, v.post.name)}
            />
          ))
        )}
      </Step>

      {/* 4. Overførsler */}
      <Step n={4} title="Overførsler" done={steps[3]} status={steps[3] ? 'Passer' : `${r.pending.transfers} at se på`}>
        {r.transfers.length === 0 ? (
          <p className="ok-text"><Check size={16} /> Alle faste overførsler passer med budgettet{data.transactions.some((t) => t.source === 'nordea-csv') ? ' og det, der er modtaget' : ''}.</p>
        ) : (
          r.transfers.map((t) => (
            <TransferRow key={t.key} t={t} data={data} person={person} isMe={t.line.personId === connection.personId}
              onSeen={() => seen(t.key, `${person(t.line.personId)} – ${t.line.name}`)}
              onUnsee={() => unsee(t.key, `${person(t.line.personId)} – ${t.line.name}`)}
              onBank={(amount) => openBankUpdate({ lineId: t.line.id, amount, from: t.month })}
              onShortfall={(gap, cm) => {
                const who = person(t.line.personId)
                dispatch({
                  message: `Udligning: ${who} – ${t.line.name} ${formatMonthShort(t.month)} → ${formatMonthShort(cm)}`,
                  apply: (d) => dismissFlag(addCorrection(d, {
                    id: newId('c'), personId: t.line.personId, month: cm, amount: fromOre(gap),
                    reason: `${gap > 0 ? 'Manglende' : 'For meget'} ${formatOre(Math.abs(gap))} på '${t.line.name}' i ${formatMonth(t.month)} (budgettet blev ændret)`,
                    settled: false, createdAt: today, appliesTo: t.month,
                  }), t.key),
                })
                toast(gap > 0
                  ? `Engangsbeløb oprettet: ${who} overfører ${formatOre(gap)} ekstra i ${monthName(cm)}. Det står under "Andet at tjekke".`
                  : `Udbetaling oprettet: ${formatOre(-gap)} til ${who} i ${monthName(cm)}. Overfør beløbet fra budgetkontoen – det står under "Andet at tjekke".`)
              }}
            />
          ))
        )}
      </Step>

      {/* 5. Andet */}
      <Step n={5} title="Andet at tjekke" done={r.pending.other === 0} status={r.pending.other === 0 ? (r.other.length ? 'Kun info' : 'Intet') : `${r.pending.other} at se på`}>
        {r.other.length === 0 ? (
          <p className="ok-text"><Check size={16} /> Intet at tjekke.</p>
        ) : (
          <div className="stack-sm">
            {r.other.map((f) => (
              <ActionCard key={f.key} severity={f.severity} title={f.title} body={f.body}
                primary={f.primary && { label: f.primary.label, onClick: () => runFlagAction(f.primary!.action) }}
                secondary={f.secondary && { label: f.secondary.label, onClick: () => runFlagAction(f.secondary!.action) }}
                extra={f.extra && { label: f.extra.label, onClick: () => runFlagAction(f.extra!.action) }} />
            ))}
          </div>
        )}
      </Step>
    </section>
  )
}

function SeenButtons({ isSeen, onSeen, onUnsee, label = '✓ Set' }: { isSeen: boolean; onSeen: () => void; onUnsee: () => void; label?: string }) {
  return isSeen ? (
    <span className="row" style={{ gap: 6 }}>
      <span className="chip chip-ok"><Check size={12} /> Set</span>
      <Button size="sm" variant="ghost" icon={<Undo2 size={14} />} onClick={onUnsee}>Fortryd</Button>
    </span>
  ) : (
    <Button size="sm" onClick={onSeen}>{label}</Button>
  )
}

function FixedRow({ f, data, onSeen, onUnsee, onUpdate }: { f: FixedPayment; data: BudgetData; onSeen: () => void; onUnsee: () => void; onUpdate: () => void }) {
  const [open, setOpen] = useState(false)
  const cat = data.categories.find((c) => c.id === f.post.categoryId)
  const offBudget = f.status === 'new-price' || f.status === 'off-budget'
  const summary =
    f.status === 'new-price'
      ? `Ny pris: ${signed(f.vsPrevious!)} siden sidst og ${kr(Math.abs(f.vsBudget))} ${f.vsBudget > 0 ? 'over' : 'under'} budget.`
      : f.status === 'off-budget'
        ? f.previous
          ? `Som sidst, men ${kr(Math.abs(f.vsBudget))} ${f.vsBudget > 0 ? 'over' : 'under'} budgettet.`
          : `Første betaling – ${kr(Math.abs(f.vsBudget))} ${f.vsBudget > 0 ? 'over' : 'under'} budgettet.`
        : `Ændret ${signed(f.vsPrevious!)} siden sidst – passer stadig med budgettet.`
  const effect = useMemo(() => {
    if (!open) return null
    try {
      const p = previewPostChange(data, f.post.id, f.suggestedMonthly, f.month, { mode: 'rule' })
      return p.lines.filter((l) => l.after !== l.before)
    } catch { return [] }
  }, [open, data, f])
  return (
    <div className={`review-item${f.seen ? ' seen' : ''}`}>
      <div className="ri-main">
        <div className="ri-title">{cat && <Dot color={cat.color} />}{f.post.name}</div>
        <div className="ri-figures num">
          <span><span className="muted">Sidste betaling<InfoTip term="Sidste betaling" /></span> {f.previous ? `${kr(f.previous.amount)} (${formatMonthShort(f.previous.month)})` : '–'}</span>
          <span><span className="muted">Nu</span> <strong>{kr(f.paid)}</strong></span>
          <span><span className="muted">Budget</span> {kr(f.budget)}</span>
        </div>
        {!f.seen && <div className={`ri-summary ${offBudget ? 'warn' : ''}`}>{summary}</div>}
      </div>
      <div className="ri-actions">
        <SeenButtons isSeen={f.seen} onSeen={onSeen} onUnsee={onUnsee} />
        {offBudget && !f.seen && <Button size="sm" variant="primary" onClick={onUpdate}>Opdatér budget…</Button>}
      </div>
      {offBudget && !f.seen && (
        <details className="ri-more" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
          <summary>Hvad sker der, hvis jeg opdaterer budgettet?</summary>
          <p className="small">
            Budgettet for {f.post.name} bliver {kr(f.suggestedMonthly)}/md. fra {formatMonth(f.month)}.
            {effect && effect.length > 0
              ? ' Så skal disse faste overførsler rettes: ' + effect.map((l) => {
                const line = data.transferLines.find((x) => x.id === l.lineId)!
                const who = data.settings.persons.find((p) => p.id === l.personId)?.name ?? ''
                return `${possessive(who)} '${line.name}' ${kr(l.before)} → ${kr(l.after)}`
              }).join(', ') + '. Det kommer som en opgave under trin 4.'
              : ' Ingen overførsler ændres.'}
            {' '}Er det kun denne gang, så tryk ✓ Set i stedet.
          </p>
        </details>
      )}
    </div>
  )
}

function VariableRow({ v, person, onCreate, onSeen, onUnsee }: { v: VariableCost; person: (id: string) => string; onCreate: () => void; onSeen: () => void; onUnsee: () => void }) {
  if (v.running) {
    const r = v.running
    const cur = r.months.at(-1)!
    return (
      <div className={`review-item${r.balance >= 0 ? ' seen' : ''}`}>
        <div className="ri-main">
          <div className="ri-title">{v.post.name}<InfoTip text={`Løbende saldo siden ${formatMonth(r.from)}: budget + indbetalinger med teksten "el til bil" − trukne elregninger. Overskud føres videre til næste måned.${r.opening ? ` Startbeløb fra tidligere indbetalinger: ${formatOre(r.opening)}.` : ''}`} /></div>
          <div className="ri-figures num">
            <span><span className="muted">Saldo</span> <strong>{formatOre(r.balance, { sign: true })}</strong></span>
            <span><span className="muted">{monthName(v.month)}: trukket</span> {kr(cur.charges)}</span>
            <span><span className="muted">budget</span> {kr(cur.budget)}</span>
            {cur.deposits > 0 && <span><span className="muted">indbetalt</span> {kr(cur.deposits)}</span>}
          </div>
          {r.balance >= 0 ? (
            <div className="ri-summary ok-text"><Check size={14} /> {r.balance > 0 ? `Overskud på ${kr(r.balance)} – føres videre (kan betales tilbage ved årsopgørelsen)` : 'Går præcis op'}</div>
          ) : (
            <div className="ri-summary warn">Mangler {kr(-r.balance)}. Overfør beløbet med teksten "el til bil" – så kategoriseres det automatisk.</div>
          )}
        </div>
        {r.balance < 0 && <div className="ri-actions"><SeenButtons isSeen={v.handled} onSeen={onSeen} onUnsee={onUnsee} /></div>}
      </div>
    )
  }
  const over = v.over > 0
  const who = Object.entries(v.perPerson).map(([pid, o]) => `${person(pid)} overfører ${kr(o)} ekstra`).join(' og ')
  return (
    <div className={`review-item${v.handled || !over ? ' seen' : ''}`}>
      <div className="ri-main">
        <div className="ri-title">{v.post.name}</div>
        <div className="ri-figures num">
          <span><span className="muted">Trukket</span> <strong>{kr(v.paid)}</strong></span>
          <span><span className="muted">Budget</span> {kr(v.budget)}</span>
          <span><span className="muted">{over ? 'Over' : 'Under'}</span> {kr(Math.abs(v.over))}</span>
        </div>
        {over && !v.handled && (
          <div className="ri-summary warn">
            Overforbrug på {kr(v.over)}. Forslag: {who} i {monthName(v.correctionMonth)}, så budgetkontoen går i nul.
          </div>
        )}
        {!over && <div className="ri-summary ok-text"><Check size={14} /> Inden for budgettet</div>}
      </div>
      {over && (
        <div className="ri-actions">
          {v.handled ? (
            <SeenButtons isSeen onSeen={onSeen} onUnsee={onUnsee} />
          ) : (
            <>
              <Button size="sm" variant="primary" onClick={onCreate}>Opret engangsbeløb</Button>
              <Button size="sm" onClick={onSeen}>✓ Set – intet beløb</Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function TransferRow({ t, data, person, isMe, onSeen, onUnsee, onBank, onShortfall }: {
  t: TransferIssue
  isMe: boolean
  onShortfall: (gap: number, month: Month) => void
  data: BudgetData
  person: (id: string) => string
  onSeen: () => void
  onUnsee: () => void
  onBank: (amount: number) => void
}) {
  const who = person(t.line.personId)
  const name = `${who} – ${t.line.name}`
  const diff = t.expected - t.bank
  const explain = useMemo(() => (t.kind === 'setup' ? explainExpectedTransfer(data, t.line.id, t.month) : []), [data, t])
  if (t.kind === 'received')
    return (
      <div className={`review-item${t.seen ? ' seen' : ''}`}>
        <div className="ri-main">
          <div className="ri-title">{name}</div>
          <div className="ri-summary warn">Modtaget {kr(t.received!)} for {monthName(t.month)}, men der er sat {kr(t.bank)} op i banken ({kr(Math.abs(t.received! - t.bank))} for {t.received! < t.bank ? 'lidt' : 'meget'}).</div>
        </div>
        <div className="ri-actions">
          <SeenButtons isSeen={t.seen} onSeen={onSeen} onUnsee={onUnsee} label="✓ Engangsafvigelse" />
          {!t.seen && <Button size="sm" variant="primary" onClick={() => onBank(t.received!)}>Opdatér "sat op" til {kr(t.received!)}</Button>}
        </div>
      </div>
    )
  if (t.kind === 'shortfall') {
    const gap = t.expected - t.received!
    const next = addMonths(t.month, 1)
    return (
      <div className={`review-item${t.seen ? ' seen' : ''}`}>
        <div className="ri-main">
          <div className="ri-title">{name}</div>
          <div className="ri-figures num">
            <span><span className="muted">Modtaget for {monthName(t.month)}</span> {kr(t.received!)}</span>
            <span><span className="muted">Skal være<InfoTip term="Skal være" /></span> <strong>{kr(t.expected)}</strong></span>
          </div>
          {!t.seen && (
            <div className="ri-summary warn">
              {kr(Math.abs(gap))} for {gap > 0 ? 'lidt' : 'meget'} i {monthName(t.month)}, fordi budgettet er ændret efter overførslen.
              Forslag: {gap > 0 ? `${who} overfører ${kr(gap)} ekstra i ${monthName(next)}.` : `udbetal ${kr(-gap)} til ${who} fra budgetkontoen i ${monthName(next)}.`}
            </div>
          )}
        </div>
        <div className="ri-actions">
          {!t.seen && <Button size="sm" variant="primary" onClick={() => onShortfall(gap, next)}>{gap > 0 ? 'Opret engangsbeløb' : 'Opret udbetaling'}</Button>}
          <SeenButtons isSeen={t.seen} onSeen={onSeen} onUnsee={onUnsee} label="✓ Set – intet beløb" />
        </div>
      </div>
    )
  }
  if (t.kind === 'missing')
    return (
      <div className={`review-item${t.seen ? ' seen' : ''}`}>
        <div className="ri-main">
          <div className="ri-title">{name}</div>
          <div className="ri-summary warn">Overførslen for {monthName(t.month)} ({kr(t.bank)}) er ikke set i de importerede posteringer.</div>
        </div>
        <div className="ri-actions"><SeenButtons isSeen={t.seen} onSeen={onSeen} onUnsee={onUnsee} /></div>
      </div>
    )
  return (
    <div className={`review-item${t.seen ? ' seen' : ''}`}>
      <div className="ri-main">
        <div className="ri-title">{name}</div>
        <div className="ri-figures num">
          <span><span className="muted">Skal være<InfoTip term="Skal være" /></span> <strong>{kr(t.expected)}</strong></span>
          <span><span className="muted">Sat op i banken<InfoTip term="Sat op i banken" /></span> {kr(t.bank)}</span>
          <span><span className="muted">Fra</span> {formatMonth(t.month)}</span>
        </div>
        {!t.seen && <div className="ri-summary warn">{kr(Math.abs(diff))} for {diff > 0 ? 'lidt' : 'meget'} hver måned, hvis intet ændres.</div>}
      </div>
      <div className="ri-actions">
        <SeenButtons isSeen={t.seen} onSeen={onSeen} onUnsee={onUnsee} label="✓ Forventet" />
      </div>
      {!t.seen && (
        <details className="ri-more">
          <summary>Hvorfor – og hvordan retter jeg det?</summary>
          <div className="explain">
            <h4>Sådan er {kr(t.expected)} regnet ud</h4>
            <ul>
              {explain.map((p) => (
                <li key={p.poolId}>
                  <strong>{p.poolName}:</strong> aftale fra {formatMonthShort(p.anchorFrom)} = {kr(p.base)}
                  {p.steps.map((s) => (
                    <div key={s.month} className="small">
                      {signed(s.delta)} fra {formatMonthShort(s.month)}: {s.posts.map((x) => `${x.name} ${formatOre(x.old, { noUnit: true })} → ${kr(x.new)}`).join(', ')} ({who} betaler {Math.round(s.share * 100)} %)
                    </div>
                  ))}
                  {p.steps.length > 0 && <div className="small">= {kr(p.total)}</div>}
                </li>
              ))}
            </ul>
            <div className="small"><strong>I alt: {kr(t.expected)}</strong></div>
            <h4>Hvorfor rette?</h4>
            <p className="small">
              Der er sat {kr(t.bank)} op. Fortsætter det, kommer der {kr(Math.abs(diff))} for {diff > 0 ? 'lidt' : 'meget'} ind på budgetkontoen hver måned
              ({kr(Math.abs(diff) * 12)} om året).
            </p>
            <h4>Sådan retter du</h4>
            <ol className="small">
              <li>{isMe ? 'Ret din' : `${who} retter sin`} faste overførsel '{t.line.name}' i netbanken til {kr(t.expected)} fra {formatMonth(t.month)}.</li>
              <li>Registrér det nye beløb her, så appen ved det:</li>
            </ol>
            <div className="row">
              <Button size="sm" variant="primary" onClick={() => onBank(t.expected)}>Registrér nyt beløb: {kr(t.expected)}</Button>
              <Button size="sm" variant="ghost" onClick={() => navigate('/budget')}>Er budgettet forkert? Gå til Budget</Button>
            </div>
          </div>
        </details>
      )}
    </div>
  )
}
