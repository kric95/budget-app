import { useRef, useState } from 'react'
import { Eye, EyeOff, FolderOpen, KeyRound } from 'lucide-react'
import type { BudgetData, PersonId } from '../types'
import { parseBudgetData } from '../schema'
import { DEFAULT_CONNECTION, saveConnection, type Connection } from '../storage/connection'
import { GitHubError, readFile } from '../storage/github'
import { readLocalFile } from '../storage/localFile'
import { Button, Card, RadioGroup, TextField } from '../ui'
import { LogoMark } from '../layout/LogoMark'

interface Props {
  onConnected: (c: Connection) => void
  onLocal: (data: BudgetData, c: Connection) => void
}

type Step = { kind: 'form' } | { kind: 'who'; persons: { id: PersonId; name: string }[]; household: string }

export default function Connect({ onConnected, onLocal }: Props) {
  const [owner, setOwner] = useState('')
  const [repo, setRepo] = useState<string>(DEFAULT_CONNECTION.repo)
  const [path, setPath] = useState<string>(DEFAULT_CONNECTION.path)
  const [token, setToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState<Step>({ kind: 'form' })
  const [personId, setPersonId] = useState<PersonId | null>(null)
  const [role, setRole] = useState<'admin' | 'viewer'>('admin')
  const fileRef = useRef<HTMLInputElement>(null)

  const target = { owner: owner.trim(), repo: repo.trim(), branch: DEFAULT_CONNECTION.branch, path: path.trim(), token: token.trim() }

  const test = async () => {
    setError(null)
    if (!target.owner || !target.repo || !target.path || !target.token) {
      setError('Udfyld alle felter.')
      return
    }
    setBusy(true)
    try {
      const { text } = await readFile(target)
      const r = parseBudgetData(JSON.parse(text))
      if (!r.ok) {
        setError('Filen blev fundet, men den ligner ikke budgetdata.')
        return
      }
      setStep({ kind: 'who', persons: r.data.settings.persons, household: r.data.settings.householdName })
      setPersonId(r.data.settings.persons[0]?.id ?? null)
    } catch (e) {
      setError(e instanceof GitHubError ? e.message : 'Filen kunne ikke læses som JSON.')
    } finally {
      setBusy(false)
    }
  }

  const connect = () => {
    if (!personId) return
    const c: Connection = { mode: 'github', ...target, role, personId }
    saveConnection(c)
    onConnected(c)
  }

  const pickLocal = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      const r = parseBudgetData(await readLocalFile(file))
      if (!r.ok) {
        setError('Filen ligner ikke budgetdata.')
        return
      }
      const pid = r.data.settings.persons[0]?.id ?? ''
      onLocal(r.data, { mode: 'local', owner: '', repo: file.name, branch: '', path: file.name, token: '', role: 'admin', personId: pid })
    } catch {
      setError('Filen kunne ikke læses som JSON.')
    }
  }

  return (
    <div className="center-page">
      <Card className="card-pad connect-card stack">
        <div className="sidebar-brand" style={{ padding: 0 }}>
          <LogoMark />
          <span>Budgetkonto</span>
        </div>
        <div>
          <h1>Forbind til jeres budgetdata</h1>
          <p className="muted" style={{ marginTop: 4 }}>
            Data ligger i et privat GitHub-repo. Tokenet gemmes kun på denne enhed.
          </p>
        </div>
        <div className="steps" aria-hidden>
          <span className={step.kind === 'form' ? 'on' : undefined}>1. Test forbindelse</span>
          <span>›</span>
          <span className={step.kind === 'who' ? 'on' : undefined}>2. Hvem er du?</span>
        </div>

        {step.kind === 'form' ? (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); void test() }}>
            <TextField label="GitHub-bruger" value={owner} onChange={setOwner} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="fx kric95" />
            <TextField label="Repo" value={repo} onChange={setRepo} autoCapitalize="none" spellCheck={false} />
            <TextField label="Fil" value={path} onChange={setPath} autoCapitalize="none" spellCheck={false} />
            <TextField
              label="Token"
              type={showToken ? 'text' : 'password'}
              value={token}
              onChange={setToken}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="github_pat_…"
              action={
                <button type="button" className="btn btn-ghost icon-btn" onClick={() => setShowToken((v) => !v)} aria-label={showToken ? 'Skjul token' : 'Vis token'}>
                  {showToken ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              }
            />
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            <Button type="submit" variant="primary" block disabled={busy} icon={<KeyRound size={16} />}>
              {busy ? 'Tester…' : 'Test forbindelse'}
            </Button>
            <details className="help">
              <summary>Sådan opretter du et token</summary>
              <ol>
                <li>Gå til GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>
                <li>Navn fx "Budgetkonto – dit navn". Udløb: 1 år.</li>
                <li>Repository access: <b>Only select repositories</b> → vælg data-repoet.</li>
                <li>Permissions → Repository permissions → <b>Contents</b>: "Read and write" (administrator) eller "Read-only" (kun visning).</li>
                <li>Klik Generate token, kopiér det og sæt det ind her.</li>
              </ol>
            </details>
            <div className="divider">eller</div>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => void pickLocal(e.target.files?.[0])} />
            <Button variant="ghost" icon={<FolderOpen size={16} />} onClick={() => fileRef.current?.click()}>
              Brug lokal fil i stedet
            </Button>
          </form>
        ) : (
          <div className="stack">
            <div className="alert alert-ok">Forbindelsen virker – fandt "{step.household}".</div>
            <RadioGroup
              legend="Hvem er du?"
              options={step.persons.map((p) => ({ value: p.id, label: p.name }))}
              value={personId}
              onChange={setPersonId}
            />
            <RadioGroup
              legend="Hvad skal du bruge appen til?"
              options={[
                { value: 'admin', label: 'Jeg administrerer budgettet', description: 'Kræver et token, der må skrive.' },
                { value: 'viewer', label: 'Kun visning', description: 'Se overførsler og status. Ingen ændringer.' },
              ]}
              value={role}
              onChange={setRole}
            />
            <div className="row">
              <Button variant="ghost" onClick={() => setStep({ kind: 'form' })}>Tilbage</Button>
              <div className="spacer" />
              <Button variant="primary" onClick={connect} disabled={!personId}>Forbind</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
