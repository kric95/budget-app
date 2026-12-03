import type { PersonId } from '../types'

export interface Connection {
  mode: 'github' | 'local'
  owner: string
  repo: string
  branch: string
  path: string
  /** Gemmes KUN i localStorage. Må aldrig logges eller sendes andre steder hen end api.github.com. */
  token: string
  role: 'admin' | 'viewer'
  personId: PersonId
}

const KEY = 'bk.connection'

export const DEFAULT_CONNECTION = {
  repo: 'budget-app-data',
  branch: 'main',
  path: 'data/budget.json',
} as const

export function loadConnection(): Connection | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const c = JSON.parse(raw) as Partial<Connection>
    if (c.mode !== 'github' || !c.owner || !c.repo || !c.token || !c.personId) return null
    return {
      mode: 'github',
      owner: c.owner,
      repo: c.repo,
      branch: c.branch || DEFAULT_CONNECTION.branch,
      path: c.path || DEFAULT_CONNECTION.path,
      token: c.token,
      role: c.role === 'viewer' ? 'viewer' : 'admin',
      personId: c.personId,
    }
  } catch {
    return null
  }
}

/** Kun GitHub-forbindelser gemmes. Lokal-fil-tilstand lever kun i hukommelsen. */
export function saveConnection(c: Connection): void {
  if (c.mode === 'github') localStorage.setItem(KEY, JSON.stringify(c))
}

export function clearConnection(): void {
  localStorage.removeItem(KEY)
}
