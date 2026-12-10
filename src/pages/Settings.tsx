import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, LogOut, RefreshCw, Trash2, Upload } from 'lucide-react'
import { useData } from '../state/DataContext'
import { useSession } from '../state/session'
import { deleteRule, renamePersonAction, restoreBackup, undismissAll, updateSettings } from '../state/actions'
import { parseBudgetData } from '../schema'
import { serialize } from '../storage/github'
import { downloadText, readLocalFile } from '../storage/localFile'
import { getToday } from '../engine/today'
import type { BudgetData } from '../types'
import { formatKr } from '../engine/money'
import { applyTarget } from '../engine/matching'
import { allocationLabel } from '../features/AllocationChip'
import { GitHubError, readFile } from '../storage/github'
import { Button, Card, CardHeader, InfoTip, Modal, MoneyField, Table, TextField, useToast } from '../ui'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="row" style={{ justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
      <span className="muted">{label}</span>
      <span style={{ fontWeight: 500, wordBreak: 'break-all', textAlign: 'right' }}>{children}</span>
    </div>
  )
}

export default function Settings() {
  const { data, connection, canEdit, dispatch, downloadLocal } = useData()
  const { logout } = useSession()
  const toast = useToast()
  const [testing, setTesting] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [names, setNames] = useState<Record<string, string>>({})
  const [warn, setWarn] = useState<number | null>(data.settings.minBalanceWarning)
  const [cutoff, setCutoff] = useState(String(data.settings.transferCutoffDay))
  const [household, setHousehold] = useState(data.settings.householdName)
  const [restore, setRestore] = useState<{ name: string; data: BudgetData } | null>(null)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    setWarn(data.settings.minBalanceWarning)
    setCutoff(String(data.settings.transferCutoffDay))
    setHousehold(data.settings.householdName)
  }, [data.settings.minBalanceWarning, data.settings.transferCutoffDay, data.settings.householdName])
  const cutoffNum = Number(cutoff)
  const cutoffOk = Number.isInteger(cutoffNum) && cutoffNum >= 1 && cutoffNum <= 31
  const settingsChanged = warn !== data.settings.minBalanceWarning || cutoffNum !== data.settings.transferCutoffDay || household.trim() !== data.settings.householdName

  const saveSettings = () => {
    if (warn === null || !cutoffOk || !household.trim()) return
    dispatch({
      message: 'Indstillinger: advarselsgrænse/skæringsdag/navn',
      apply: (d) => updateSettings(d, { minBalanceWarning: warn, transferCutoffDay: cutoffNum, householdName: household.trim() }),
    })
    toast('Indstillingerne er gemt. Prognose og handlinger er opdateret.')
  }

  const backup = () => {
    downloadText(serialize(data), `budget-backup-${getToday()}.json`)
    toast('Backup hentet. Gem filen et sikkert sted – den indeholder alle jeres data.')
  }

  const pickBackup = async (file: File | undefined) => {
    setRestoreError(null)
    if (!file) return
    try {
      const r = parseBudgetData(await readLocalFile(file))
      if (!r.ok) return setRestoreError('Filen ligner ikke en backup fra appen.')
      setRestore({ name: file.name, data: r.data })
    } catch {
      setRestoreError('Filen kunne ikke læses som JSON.')
    }
  }
  useEffect(() => {
    setNames(Object.fromEntries(data.settings.persons.map((p) => [p.id, p.name])))
  }, [data.settings.persons])

  const me = data.settings.persons.find((p) => p.id === connection.personId)
  const isLocal = connection.mode === 'local'

  const test = async () => {
    setTesting(true)
    try {
      await readFile(connection)
      toast('Forbindelsen virker')
    } catch (e) {
      toast(e instanceof GitHubError ? e.message : 'Forbindelsen fejlede')
    } finally {
      setTesting(false)
    }
  }

  const changed = data.settings.persons.filter((p) => (names[p.id] ?? '').trim() && names[p.id].trim() !== p.name)
  const saveNames = () => {
    for (const p of changed) dispatch(renamePersonAction(p.id, p.name, names[p.id].trim()))
  }

  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <Card>
        <CardHeader title="Forbindelse" />
        <div className="card-body">
          {isLocal ? (
            <>
              <Row label="Tilstand">Lokal fil</Row>
              <Row label="Fil">{connection.path}</Row>
              <p className="muted small" style={{ marginTop: 12 }}>
                Ændringer gemmes kun i browseren, indtil du henter filen.
              </p>
            </>
          ) : (
            <>
              <Row label="Repo">{connection.owner}/{connection.repo}</Row>
              <Row label="Fil">{connection.path}</Row>
              <Row label="Du er">{me?.name ?? connection.personId}</Row>
              <Row label="Rolle">{connection.role === 'admin' ? 'Administrerer budgettet' : 'Kun visning'}</Row>
            </>
          )}
          <div className="row" style={{ marginTop: 16 }}>
            {isLocal ? (
              <Button variant="primary" icon={<Download size={16} />} onClick={downloadLocal}>Hent budget.json</Button>
            ) : (
              <Button icon={<RefreshCw size={16} />} onClick={() => void test()} disabled={testing}>
                {testing ? 'Tester…' : 'Test forbindelse'}
              </Button>
            )}
            <Button variant="ghost" icon={<LogOut size={16} />} onClick={() => setConfirmLogout(true)}>
              Log ud på denne enhed
            </Button>
          </div>
        </div>
      </Card>

      {canEdit && (
        <Card>
          <CardHeader title="Personnavne" />
          <form className="card-body stack" onSubmit={(e) => { e.preventDefault(); saveNames() }}>
            {data.settings.persons.map((p, i) => (
              <TextField
                key={p.id}
                label={`Person ${i + 1}`}
                value={names[p.id] ?? ''}
                onChange={(v) => setNames((n) => ({ ...n, [p.id]: v }))}
              />
            ))}
            <div>
              <Button type="submit" variant="primary" disabled={changed.length === 0}>Gem navne</Button>
            </div>
          </form>
        </Card>
      )}


      {canEdit && (
        <Card>
          <CardHeader title="Budget og saldo" />
          <form className="card-body stack" onSubmit={(e) => { e.preventDefault(); saveSettings() }}>
            <TextField label="Navn på budgettet" value={household} onChange={setHousehold} hint="Vises øverst i menuen." />
            <MoneyField label="Advarselsgrænse for saldo" value={warn} onChange={setWarn}
              hint="Appen advarer, hvis prognosen viser, at saldoen falder under dette beløb de næste 3 måneder." />
            <TextField label="Skæringsdag for overførsler" value={cutoff} onChange={setCutoff} inputMode="numeric"
              error={cutoffOk ? null : 'Skriv en dag mellem 1 og 31'}
              hint="Overførsler, der kommer ind på eller efter denne dag, tæller for næste måned (fx Idas overførsler den 30.)." />
            <div><Button type="submit" variant="primary" disabled={!settingsChanged || warn === null || !cutoffOk || !household.trim()}>Gem</Button></div>
          </form>
        </Card>
      )}

      <Card>
        <CardHeader title={<>Backup<InfoTip text="Data gemmes allerede i det private GitHub-repo, hvor hver ændring kan findes i historikken. En backup-fil er en ekstra kopi, du selv opbevarer." /></>} />
        <div className="card-body stack-sm">
          <div className="row">
            <Button icon={<Download size={16} />} onClick={backup}>Download backup (JSON)</Button>
            {canEdit && (
              <>
                <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { void pickBackup(e.target.files?.[0]); e.target.value = '' }} />
                <Button variant="ghost" icon={<Upload size={16} />} onClick={() => fileRef.current?.click()}>Indlæs backup…</Button>
              </>
            )}
          </div>
          {restoreError && <div className="alert alert-error">{restoreError}</div>}
        </div>
      </Card>

      {canEdit && data.dismissedFlags.length > 0 && (
        <Card className="card-pad row">
          <span>{data.dismissedFlags.length} afviste handlinger er skjult.</span>
          <div className="spacer" />
          <Button onClick={() => { dispatch({ message: 'Vis afviste handlinger igen', apply: undismissAll }); toast('Afviste handlinger vises igen på overblikket') }}>
            Vis afviste handlinger igen
          </Button>
        </Card>
      )}


      {canEdit && (
        <details className="card collapsible">
          <summary className="card-header">
            <h2 style={{ fontSize: 16 }}>Regler ({data.rules.length})</h2>
            <span className="small muted">Hvordan posteringer genkendes ved import</span>
          </summary>
          <Table
            caption="Regler"
            rows={[...data.rules].reverse()}
            rowKey={(r) => r.id}
            mobileTitle={(r) => r.match.textContains.join(' / ')}
            columns={[
              { key: 'text', header: 'Tekst', render: (r) => <span className="mono">{r.match.textContains.join(' / ')}</span> },
              { key: 'dir', header: 'Retning', render: (r) => (r.match.direction === 'out' ? 'Ud' : 'Ind') },
              {
                key: 'range', header: 'Beløb',
                render: (r) => r.match.amountMin === undefined && r.match.amountMax === undefined
                  ? <span className="subtle">alle</span>
                  : `${formatKr(r.match.amountMin ?? 0, { noUnit: true })}–${r.match.amountMax !== undefined ? formatKr(r.match.amountMax) : '∞'}`,
              },
              {
                key: 'target', header: 'Placeres som',
                render: (r) => r.target.kind === 'split'
                  ? `Del op (${r.target.parts.length + 1} udgifter)`
                  : allocationLabel(data, applyTarget(data, r.target, { date: '2000-01-01', amount: r.match.direction === 'out' ? -1 : 1, text: '' })![0]).label,
              },
              { key: 'src', header: 'Kilde', render: (r) => ({ seed: 'Fra start', learned: 'Lært', manual: 'Manuel' })[r.source] },
              {
                key: 'del', header: '',
                render: (r) => (
                  <button className="btn btn-ghost icon-btn" aria-label={`Slet regel ${r.match.textContains[0]}`}
                    onClick={() => dispatch({ message: `Regel slettet: "${r.match.textContains[0]}"`, apply: (d) => deleteRule(d, r.id) })}>
                    <Trash2 size={16} />
                  </button>
                ),
              },
            ]}
          />
        </details>
      )}

      <Modal
        open={!!restore}
        onClose={() => setRestore(null)}
        title="Indlæs backup?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRestore(null)}>Annullér</Button>
            <Button variant="danger" onClick={() => {
              const b = restore!
              dispatch({ message: `Gendannet fra backup (${b.name})`, apply: (d) => restoreBackup(d, b.data) })
              setRestore(null)
              toast('Data er gendannet fra backup.')
            }}>Erstat alle data</Button>
          </>
        }
      >
        {restore && (
          <div className="stack-sm">
            <p>Alle nuværende data erstattes med indholdet af <strong>{restore.name}</strong>:</p>
            <ul className="small" style={{ margin: 0 }}>
              <li>{restore.data.posts.length} udgifter, {restore.data.transactions.length} posteringer, {restore.data.rules.length} regler</li>
              <li>Seneste import: {restore.data.importLog.at(-1)?.importedAt.slice(0, 10) ?? 'ingen'}</li>
            </ul>
            <p className="small muted">{connection.mode === 'github' ? 'Den nuværende version kan stadig findes i GitHub-historikken.' : 'Husk at hente filen bagefter, hvis du vil beholde ændringen.'}</p>
          </div>
        )}
      </Modal>

      <Modal
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        title="Log ud på denne enhed?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmLogout(false)}>Annullér</Button>
            <Button variant="danger" onClick={logout}>Log ud</Button>
          </>
        }
      >
        <p>
          {isLocal
            ? 'Ugemte ændringer i den lokale fil går tabt.'
            : 'Tokenet slettes fra denne enhed. Dine data i GitHub påvirkes ikke.'}
        </p>
      </Modal>
    </div>
  )
}
