import { useState } from 'react'
import { Pencil, Settings2 } from 'lucide-react'
import type { Post } from '../types'
import { useData } from '../state/DataContext'
import { useBasics } from '../state/useDerived'
import { chargeFactor, expectedCharge } from '../engine/budget'
import { paid } from '../engine/paid'
import { formatKr, formatOre } from '../engine/money'
import { formatMonthShort, yearMonths } from '../engine/months'
import { runningBalance } from '../engine/running'
import { Badge, Button, Dot, Drawer, scheduleLabel } from '../ui'
import { monthOf } from '../engine/months'
import { getToday } from '../engine/today'
import { useDialogs } from './Dialogs'
import { PostSettingsForm } from './PostSettingsForm'

const FLAG_MODE: Record<Post['flagMode'], string> = {
  exact: 'Præcist beløb (advar ved afvigelse over 1 kr.)',
  tolerance: 'Med tolerance',
  none: 'Varierer – ingen advarsler',
}

export function PostDrawer({ post, year, onClose }: { post: Post | null; year: number; onClose: () => void }) {
  const { data, canEdit } = useData()
  const b = useBasics()
  const { openWizard, openPaymentChange } = useDialogs()
  const [editing, setEditing] = useState(false)
  if (!post) return null
  // Vis altid den nyeste udgave af posten
  post = data.posts.find((p) => p.id === post!.id) ?? post
  const cat = b.categoryById.get(post.categoryId)
  const pool = b.poolById.get(post.poolId)
  const versions = [...post.amounts].sort((a, b) => (a.from < b.from ? 1 : -1))
  const rules = data.rules.filter(
    (r) =>
      (r.target.kind === 'post' && r.target.postId === post.id) ||
      (r.target.kind === 'split' && (r.target.remainderPostId === post.id || r.target.parts.some((p) => p.postId === post.id))),
  )
  const months = yearMonths(year).map((m) => ({ m, exp: expectedCharge(post, m), paid: paid(data, post.id, m) }))
  const running = runningBalance(data, post, monthOf(getToday()))

  return (
    <Drawer open onClose={onClose} title={post.name}>
      <div className="stack">
        <div className="row small">
          {cat && <span className="row" style={{ gap: 6 }}><Dot color={cat.color} />{cat.name}</span>}
          <span className="muted">· Fordeling: {pool?.name ?? post.poolId}</span>
          {post.archived && <Badge tone="neutral">Ophørt</Badge>}
        </div>
        {post.note && <p className="muted">{post.note}</p>}
        {canEdit && (
          <Button variant="primary" block icon={<Pencil size={16} />} onClick={() => { const id = post!.id; onClose(); openWizard({ postId: id, from: monthOf(getToday()) }) }}>
            Ændr beløb
          </Button>
        )}
        {canEdit && !post.archived && (
          <Button variant="secondary" block onClick={() => { const id = post!.id; onClose(); openPaymentChange({ postId: id, lastMonth: monthOf(getToday()) }) }}>
            Ny betalingsaftale… (ny frekvens fra en bestemt måned)
          </Button>
        )}

        <section>
          <h3 style={{ marginBottom: 8 }}>Beløbshistorik</h3>
          <ol className="timeline">
            {versions.map((v) => (
              <li key={v.from}>
                <div><strong>fra {formatMonthShort(v.from)}</strong> · {formatKr(v.monthly)}/md.</div>
                {v.note && <div className="small muted">{v.note}</div>}
              </li>
            ))}
          </ol>
        </section>

        {running && (
          <section>
            <h3 style={{ marginBottom: 8 }}>Løbende saldo siden {formatMonthShort(running.from)}</h3>
            <p className="small muted" style={{ marginBottom: 8 }}>Budget + indbetalinger − træk, ført videre fra måned til måned.</p>
            <table className="table" style={{ border: '1px solid var(--border)', borderRadius: 8 }}>
              <thead><tr><th>Måned</th><th className="r">Budget</th><th className="r">Indbetalt</th><th className="r">Trukket</th><th className="r">Saldo</th></tr></thead>
              <tbody>
                {running.opening !== 0 && (
                  <tr><td colSpan={4}>Startbeløb (indbetalinger før {formatMonthShort(running.from)})</td><td className="r"><strong>{formatOre(running.opening, { sign: true })}</strong></td></tr>
                )}
                {running.months.map((r) => (
                  <tr key={r.month}>
                    <td>{formatMonthShort(r.month)}</td>
                    <td className="r">{formatOre(r.budget)}</td>
                    <td className="r">{r.deposits ? formatOre(r.deposits) : <span className="subtle">–</span>}</td>
                    <td className="r">{r.charges ? formatOre(r.charges) : <span className="subtle">–</span>}</td>
                    <td className="r" style={{ color: r.balance < 0 ? 'var(--danger-text)' : undefined }}><strong>{formatOre(r.balance, { sign: true })}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section>
          <h3 style={{ marginBottom: 8 }}>{year}: forventet og trukket</h3>
          <table className="table" style={{ border: '1px solid var(--border)', borderRadius: 8 }}>
            <thead>
              <tr><th>Måned</th><th className="r">Forventet</th><th className="r">Trukket</th></tr>
            </thead>
            <tbody>
              {months.map((r) => (
                <tr key={r.m}>
                  <td>{formatMonthShort(r.m)}</td>
                  <td className="r">{r.exp ? formatOre(r.exp) : <span className="subtle">–</span>}</td>
                  <td className="r">{r.paid ? formatOre(r.paid) : <span className="subtle">–</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h3 style={{ marginBottom: 8 }}>Genkendes i banken på</h3>
          {rules.length === 0 ? (
            <p className="muted small">Ingen regler endnu. Posteringer lander i indbakken, og appen lærer reglen, når du kategoriserer.</p>
          ) : (
            <ul className="plain-list">
              {rules.map((r) => (
                <li key={r.id}>
                  <span className="mono">{r.match.textContains.join(' / ')}</span>
                  {(r.match.amountMin !== undefined || r.match.amountMax !== undefined) && (
                    <span className="small muted"> · {r.match.amountMin !== undefined ? formatKr(r.match.amountMin, { noUnit: true }) : '0'}–{r.match.amountMax !== undefined ? formatKr(r.match.amountMax) : '∞'}</span>
                  )}
                  {r.target.kind === 'split' && <span className="small muted"> · deles op</span>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h3>Indstillinger</h3>
            {canEdit && !editing && <Button size="sm" variant="ghost" icon={<Settings2 size={16} />} onClick={() => setEditing(true)}>Rediger</Button>}
          </div>
          {editing ? (
            <PostSettingsForm post={post} onDone={() => setEditing(false)} />
          ) : (
            <dl className="kv-list">
              <dt>Trækkes</dt><dd>{scheduleLabel(post)}{chargeFactor(post) !== 1 ? ` (${chargeFactor(post)} mdr. ad gangen)` : ''}{post.chargesFrom ? ` · første træk ${formatMonthShort(post.chargesFrom)}` : ''}</dd>
              <dt>Advarsler</dt><dd>{FLAG_MODE[post.flagMode]}{post.flagMode === 'tolerance' && post.tolerancePct !== undefined ? ` ±${post.tolerancePct} %` : ''}</dd>
              <dt>Fordeling</dt><dd>{pool?.name ?? post.poolId}</dd>
              <dt>Status</dt><dd>{post.archived ? 'Ophørt' : 'Aktiv'}</dd>
            </dl>
          )}
        </section>
      </div>
    </Drawer>
  )
}
