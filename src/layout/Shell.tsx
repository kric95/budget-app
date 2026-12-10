import { useMemo, useState } from 'react'
import { Upload } from 'lucide-react'
import { useData } from '../state/DataContext'
import { MonthContext, useFlags } from '../state/useDerived'
import { DialogsProvider } from '../features/Dialogs'
import { useRoute, navigate } from '../router/hashRouter'
import { getToday } from '../engine/today'
import { reviewMonth } from '../engine/review'
import { monthOf } from '../engine/months'
import { Badge, Button, Modal, MonthPicker, SaveIndicator } from '../ui'
import { BOTTOM_ADMIN, BOTTOM_VIEWER, MORE_ROUTE, findRoute, routesFor } from './routes'
import { LogoMark } from './LogoMark'

export function Shell() {
  const { data, connection, canEdit, saveStatus, saveError, retrySave, reload, downloadLocal } = useData()
  const path = useRoute()
  const viewer = connection.role === 'viewer'
  const route = findRoute(path, viewer)
  const [month, setMonth] = useState(() => monthOf(getToday()))
  const monthState = useMemo(() => ({ month, setMonth }), [month])
  const routes = routesFor(viewer)
  const inboxCount = data.transactions.filter((t) => t.status === 'needs-review').length
  const flags = useFlags()
  const today = getToday()
  const review = useMemo(
    () => (viewer ? null : reviewMonth(data, monthOf(today), today, { role: connection.role, personId: connection.personId })),
    [data, viewer, today, connection.role, connection.personId],
  )
  const urgent = viewer ? flags.filter((f) => f.severity !== 'info').length : review!.pending.total
  // Overførsler der skal rettes i banken (eller ikke passer) – vises ved "Overførsler"
  const transferTodo = review ? review.transfers.filter((t) => !t.seen).length : flags.filter((f) => f.type === 'TRANSFER_SETUP_MISMATCH').length
  const badgeFor = (p: string) =>
    p === '/indbakke' && inboxCount > 0 ? <Badge>{inboxCount}</Badge>
      : p === '/' && urgent > 0 ? <Badge tone={flags.some((f) => f.severity === 'error') ? 'danger' : undefined}>{urgent}</Badge>
        : p === '/overforsler' && transferTodo > 0 ? <Badge tone="warning">{transferTodo}</Badge>
          : null
  const bottom = (viewer ? BOTTOM_VIEWER : BOTTOM_ADMIN).map((p) => routes.find((r) => r.path === p)!).filter(Boolean)
  const Page = route.page

  return (
    <MonthContext.Provider value={monthState}>
      <DialogsProvider>
      <div className="app">
        <a href="#indhold" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('indhold')?.focus() }}>Spring til indhold</a>
        <aside className="sidebar" aria-label="Hovedmenu">
          <div className="sidebar-brand">
            <LogoMark />
            <span>{data.settings.householdName}</span>
          </div>
          <nav className="nav">
            {routes.map((r) => (
              <a key={r.path} href={`#${r.path}`} className="nav-item" aria-current={r.path === route.path ? 'page' : undefined} title={r.nav}>
                <r.icon size={20} aria-hidden />
                <span>{r.nav}</span>
                {badgeFor(r.path)}
              </a>
            ))}
          </nav>
          <div className="sidebar-foot">
            {data.settings.persons.find((p) => p.id === connection.personId)?.name ?? ''}
            {viewer ? ' · kun visning' : ''}
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div className="topbar-inner">
              <h1>{route.title}</h1>
              {route.month && <MonthPicker value={month} onChange={setMonth} />}
              <SaveIndicator
                status={saveStatus}
                local={connection.mode === 'local'}
                readOnly={!canEdit}
                onRetry={retrySave}
                onDownload={downloadLocal}
              />
              {canEdit && route.path !== '/import' && (
                <Button variant="primary" className="hide-mobile" icon={<Upload size={16} />} onClick={() => navigate('/import')}>
                  Importér CSV
                </Button>
              )}
            </div>
            {saveStatus === 'error' && saveError && (
              <div className="topbar-inner" style={{ paddingTop: 0 }}>
                <span className="small" style={{ color: 'var(--danger-text)' }}>{saveError}</span>
              </div>
            )}
          </header>
          <main className="content" id="indhold" tabIndex={-1}>
            <Page />
          </main>
        </div>

        <nav className="bottomnav" aria-label="Hovedmenu">
          {[...bottom, MORE_ROUTE].map((r) => (
            <a key={r.path} href={`#${r.path}`} aria-current={r.path === route.path ? 'page' : undefined}>
              <r.icon size={22} aria-hidden />
              {r.nav}
              {badgeFor(r.path)}
            </a>
          ))}
        </nav>

        <Modal
          open={saveStatus === 'conflict'}
          onClose={() => {}}
          locked
          title="Data er ændret på en anden enhed"
          footer={<Button variant="primary" onClick={reload} data-autofocus>Genindlæs</Button>}
        >
          <p>Genindlæs for at se de nyeste data. Din seneste ændring er ikke gemt.</p>
        </Modal>
      </div>
      </DialogsProvider>
    </MonthContext.Provider>
  )
}
