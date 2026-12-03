import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { BudgetData } from '../types'
import { parseBudgetData } from '../schema'
import type { Connection } from '../storage/connection'
import { GitHubError, readFile, serialize, writeFile } from '../storage/github'
import { downloadText } from '../storage/localFile'
import { commitMessage, createSaver, type SaveStatus, type Saver } from './saver'
import type { Action } from './actions'

export type LoadState =
  | { kind: 'loading' }
  | { kind: 'error'; title: string; details: string[]; retryable: boolean }
  | { kind: 'ready' }

interface DataContextValue {
  connection: Connection
  data: BudgetData
  canEdit: boolean
  saveStatus: SaveStatus
  saveError: string | null
  dispatch: (action: Action) => void
  retrySave: () => void
  reload: () => void
  /** Kun lokal-fil-tilstand: hent budget.json. */
  downloadLocal: () => void
}

const Ctx = createContext<DataContextValue | null>(null)

export function useData(): DataContextValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useData skal bruges inde i DataProvider')
  return v
}

interface ProviderProps {
  connection: Connection
  /** Til lokal-fil-tilstand: data indlæst fra en fil. */
  initialData?: BudgetData
  /** Vises mens data hentes eller ved fejl. */
  renderStatus: (s: Exclude<LoadState, { kind: 'ready' }>, reload: () => void) => ReactNode
  children: ReactNode
}

export function DataProvider({ connection, initialData, renderStatus, children }: ProviderProps) {
  const [load, setLoad] = useState<LoadState>(initialData ? { kind: 'ready' } : { kind: 'loading' })
  const [data, setData] = useState<BudgetData | null>(initialData ?? null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const shaRef = useRef<string>('')
  const dataRef = useRef<BudgetData | null>(data)
  const saverRef = useRef<Saver<BudgetData> | null>(null)

  const isLocal = connection.mode === 'local'
  const canEdit = connection.role === 'admin'

  // Indlæs fra GitHub
  useEffect(() => {
    if (isLocal) return
    let cancelled = false
    setLoad({ kind: 'loading' })
    readFile(connection)
      .then(({ text, sha }) => {
        if (cancelled) return
        let json: unknown
        try {
          json = JSON.parse(text)
        } catch {
          setLoad({ kind: 'error', title: 'Datafilen er ikke gyldig JSON', details: [], retryable: true })
          return
        }
        const r = parseBudgetData(json)
        if (!r.ok) {
          setLoad({ kind: 'error', title: 'Datafilen har en uventet opbygning', details: r.issues.slice(0, 20), retryable: true })
          return
        }
        shaRef.current = sha
        dataRef.current = r.data
        setData(r.data)
        setSaveStatus('saved')
        setSaveError(null)
        setLoad({ kind: 'ready' })
      })
      .catch((e: unknown) => {
        if (cancelled) return
        const msg = e instanceof GitHubError ? e.message : 'Ukendt fejl ved hentning af data.'
        setLoad({ kind: 'error', title: 'Kunne ikke hente data', details: [msg], retryable: true })
      })
    return () => {
      cancelled = true
    }
  }, [connection, isLocal, reloadKey])

  // Gemmekø (kun GitHub + admin)
  useEffect(() => {
    if (isLocal || !canEdit) return
    const saver = createSaver<BudgetData>({
      delay: 800,
      save: async (d, msgs) => {
        shaRef.current = await writeFile(connection, serialize(d), shaRef.current, commitMessage(msgs))
      },
      onStatus: (s, err) => {
        setSaveStatus(s)
        setSaveError(err instanceof GitHubError ? err.message : err ? 'Kunne ikke gemme.' : null)
      },
      isConflict: (e) => e instanceof GitHubError && e.kind === 'conflict',
    })
    saverRef.current = saver
    return () => {
      saver.dispose()
      saverRef.current = null
    }
  }, [connection, isLocal, canEdit, reloadKey])

  // Advarsel ved lukning med ugemte ændringer
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      const pending = isLocal ? saveStatus === 'dirty' : (saverRef.current?.hasPending() ?? false)
      if (pending) e.preventDefault()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [isLocal, saveStatus])

  const dispatch = useCallback(
    (action: Action) => {
      if (!canEdit || !dataRef.current) return
      const next = action.apply(dataRef.current)
      if (next === dataRef.current) return
      dataRef.current = next
      setData(next)
      if (isLocal) setSaveStatus('dirty')
      else saverRef.current?.schedule(next, action.message)
    },
    [canEdit, isLocal],
  )

  const retrySave = useCallback(() => saverRef.current?.retry(), [])
  const reload = useCallback(() => setReloadKey((k) => k + 1), [])
  const downloadLocal = useCallback(() => {
    if (!dataRef.current) return
    downloadText(serialize(dataRef.current), 'budget.json')
    setSaveStatus('saved')
  }, [])

  const value = useMemo<DataContextValue | null>(
    () =>
      data
        ? { connection, data, canEdit, saveStatus, saveError, dispatch, retrySave, reload, downloadLocal }
        : null,
    [connection, data, canEdit, saveStatus, saveError, dispatch, retrySave, reload, downloadLocal],
  )

  if (load.kind !== 'ready' || !value) return <>{renderStatus(load.kind === 'ready' ? { kind: 'loading' } : load, reload)}</>
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
