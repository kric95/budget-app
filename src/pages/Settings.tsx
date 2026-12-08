import { useEffect, useState, type ReactNode } from 'react'
import { Download, LogOut, RefreshCw, Trash2 } from 'lucide-react'
import { useData } from '../state/DataContext'
import { useSession } from '../state/session'
import { deleteRule, renamePersonAction, undismissAll } from '../state/actions'
import { formatKr } from '../engine/money'
import { applyTarget } from '../engine/matching'
import { allocationLabel } from '../features/AllocationChip'
import { GitHubError, readFile } from '../storage/github'
import { Button, Card, CardHeader, Modal, Table, TextField, useToast } from '../ui'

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
          <CardHeader title={`Regler (${data.rules.length})`} />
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
        </Card>
      )}

      {canEdit && data.dismissedFlags.length > 0 && (
        <Card className="card-pad row">
          <span>{data.dismissedFlags.length} afviste handlinger er skjult.</span>
          <div className="spacer" />
          <Button onClick={() => { dispatch({ message: 'Vis afviste handlinger igen', apply: undismissAll }); toast('Afviste handlinger vises igen på overblikket') }}>
            Vis afviste handlinger igen
          </Button>
        </Card>
      )}

      <p className="muted small">Flere indstillinger (advarselsgrænse, backup) kommer i en senere version.</p>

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
