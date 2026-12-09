import { useMemo, useState } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { useDialogs } from '../features/Dialogs'
import type { Post } from '../types'
import { useData } from '../state/DataContext'
import { useBasics, useSelectedMonth, useToday } from '../state/useDerived'
import { chargeFactor, expectedCharge, expectedToDate, postMonthly, yearBudget } from '../engine/budget'
import { lastCharge, paidToDate, type LastCharge } from '../engine/paid'
import { formatOre, toOre } from '../engine/money'
import { formatDate, makeMonth, monthName, monthOf, yearOf } from '../engine/months'
import { Button, Card, Dot, ProgressBar, StatusChip, Table, YearPicker, scheduleLabel, type StatusTone } from '../ui'
import { PostDrawer } from '../features/PostDrawer'

/** Hvilken måned "til dato" og "pr. md." regnes ud fra for et givet år. */
function refMonth(year: number, today: string) {
  const cur = monthOf(today)
  if (year === yearOf(cur)) return cur
  return year < yearOf(cur) ? makeMonth(year, 12) : makeMonth(year, 1)
}

function chargeStatus(post: Post, lc: LastCharge | null, tolKr: number): { tone: StatusTone; label: string } {
  if (!lc) return { tone: 'pending', label: 'Ingen træk endnu' }
  const exp = expectedCharge(post, lc.month)
  if (exp === 0) return { tone: 'warning', label: 'Uventet måned' }
  const diff = Math.abs(lc.amount - exp)
  if (post.flagMode === 'exact' && diff > toOre(tolKr)) return { tone: 'warning', label: 'Afviger' }
  if (post.flagMode === 'tolerance' && diff > exp * ((post.tolerancePct ?? 0) / 100)) return { tone: 'warning', label: 'Afviger' }
  return { tone: 'ok', label: 'OK' }
}

export default function Budget() {
  const { data, canEdit } = useData()
  const { openWizard } = useDialogs()
  const { month } = useSelectedMonth()
  const today = useToday()
  const b = useBasics()
  const [year, setYear] = useState(yearOf(month))
  const [open, setOpen] = useState<Post | null>(null)
  const ref = refMonth(year, today)
  const hasToDate = year <= yearOf(today)

  const rowsFor = (posts: Post[]) =>
    posts
      .sort((a, c) => a.order - c.order)
      .map((p) => {
        const lc = lastCharge(data, p.id)
        return { post: p, lc, status: chargeStatus(p, lc, data.settings.exactToleranceKr) }
      })

  const cards = useMemo(
    () =>
      b.sortedCategories.map((cat) => {
        const posts = data.posts.filter((p) => p.categoryId === cat.id)
        const active = posts.filter((p) => !p.archived)
        return {
          cat,
          yearBudget: posts.reduce((s, p) => s + yearBudget(p, year), 0),
          expected: hasToDate ? posts.reduce((s, p) => s + expectedToDate(p, ref), 0) : 0,
          paid: hasToDate ? posts.reduce((s, p) => s + paidToDate(data, p, ref), 0) : 0,
          rows: rowsFor(active),
        }
      }),
    [data, year, ref, hasToDate, b.sortedCategories],
  )
  const archived = rowsFor(data.posts.filter((p) => p.archived))

  const columns = [
    {
      key: 'name', header: 'Udgift',
      render: (r: (typeof archived)[number]) => <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>{r.post.name}<ChevronRight size={14} className="subtle" aria-hidden /></span>,
    },
    { key: 'sched', header: 'Trækkes', render: (r: (typeof archived)[number]) => <span className="chip">{scheduleLabel(r.post)}</span> },
    { key: 'pm', header: 'Pr. md.', align: 'right' as const, render: (r: (typeof archived)[number]) => formatOre(postMonthly(r.post, ref)) },
    {
      key: 'pt', header: 'Pr. træk', align: 'right' as const,
      render: (r: (typeof archived)[number]) => (chargeFactor(r.post) === 1 ? <span className="subtle">–</span> : formatOre(Math.round(postMonthly(r.post, ref) * chargeFactor(r.post)))),
    },
    {
      key: 'last', header: 'Seneste træk', align: 'right' as const,
      render: (r: (typeof archived)[number]) => <LastChargeCell post={r.post} lc={r.lc} />,
    },
    { key: 'status', header: 'Status', render: (r: (typeof archived)[number]) => <StatusChip tone={r.status.tone}>{r.status.label}</StatusChip> },
    ...(canEdit
      ? [{
          key: 'edit', header: '',
          render: (r: (typeof archived)[number]) => (
            <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); openWizard({ postId: r.post.id, from: monthOf(today) }) }}>
              Ændr beløb
            </Button>
          ),
        }]
      : []),
  ]

  return (
    <div className="stack">
      <div className="row">
        <YearPicker value={year} onChange={setYear} />
        <span className="muted small">
          {hasToDate ? `Til dato = januar–${monthName(ref)} ${year}` : 'Året er ikke begyndt'}
        </span>
        <div className="spacer" />
        {canEdit && <Button variant="secondary" icon={<Plus size={16} />} onClick={() => openWizard({ from: monthOf(today) })}>Ny udgift</Button>}
      </div>

      {cards.map((c) => (
        <Card key={c.cat.id}>
          <div className="card-header" style={{ flexWrap: 'wrap' }}>
            <Dot color={c.cat.color} />
            <h2 style={{ fontSize: 16 }}>{c.cat.name}</h2>
            <span className="muted small">Årets budget {formatOre(c.yearBudget)}</span>
            <div className="spacer" />
            {hasToDate && (
              <div style={{ minWidth: 220 }} className="small">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="muted">Trukket til dato</span>
                  <span className="num">{formatOre(c.paid)} af {formatOre(c.expected)}</span>
                </div>
                <ProgressBar value={c.paid} max={c.expected} label={`${c.cat.name}: trukket til dato`} />
              </div>
            )}
          </div>
          {c.rows.length === 0 ? (
            <p className="card-body muted">Ingen aktive udgifter.</p>
          ) : (
            <Table caption={c.cat.name} rows={c.rows} rowKey={(r) => r.post.id} onRowClick={(r) => setOpen(r.post)} columns={columns} />
          )}
        </Card>
      ))}

      {archived.length > 0 && (
        <details className="card collapsible">
          <summary className="card-header">
            <h2 style={{ fontSize: 16 }}>Ophørte ({archived.length})</h2>
          </summary>
          <Table caption="Ophørte udgifter" rows={archived} rowKey={(r) => r.post.id} onRowClick={(r) => setOpen(r.post)} columns={columns} />
        </details>
      )}

      <PostDrawer key={open?.id ?? "none"} post={open} year={year} onClose={() => setOpen(null)} />
    </div>
  )
}

function LastChargeCell({ post, lc }: { post: Post; lc: LastCharge | null }) {
  if (!lc) return <span className="subtle">–</span>
  const exp = expectedCharge(post, lc.month)
  const diff = lc.amount - exp
  const arrow = exp > 0 && Math.abs(diff) >= 100 ? (diff > 0 ? '▲' : '▼') : ''
  const title = exp > 0 ? `Forventet ${formatOre(exp)}` : 'Der var ikke forventet træk i den måned'
  return (
    <span title={title}>
      <span className="num">{formatOre(lc.amount)}</span>
      {arrow && <span style={{ color: diff > 0 ? 'var(--warning-text)' : 'var(--info-text)', marginLeft: 4 }} aria-label={diff > 0 ? 'mere end forventet' : 'mindre end forventet'}>{arrow}</span>}
      <span className="small muted" style={{ display: 'block' }}>{formatDate(lc.date, true)}</span>
    </span>
  )
}
