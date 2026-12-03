import type { Connection } from './connection'
import { decodeBase64Utf8, encodeBase64Utf8 } from './base64'

export type GitHubErrorKind = 'unauthorized' | 'forbidden' | 'not-found' | 'conflict' | 'offline' | 'other'

const MESSAGES: Record<GitHubErrorKind, string> = {
  unauthorized: 'Token er ugyldigt eller udløbet – opret et nyt.',
  forbidden: 'Tokenet må ikke skrive – er det et læse-token?',
  'not-found': 'Repo eller fil findes ikke, eller tokenet har ikke adgang.',
  conflict: 'Data er ændret på en anden enhed.',
  offline: 'Ingen forbindelse til GitHub. Tjek dit internet.',
  other: 'GitHub svarede med en uventet fejl.',
}

export class GitHubError extends Error {
  readonly kind: GitHubErrorKind
  readonly status: number | null
  constructor(kind: GitHubErrorKind, status: number | null) {
    super(MESSAGES[kind] + (kind === 'other' && status ? ` (HTTP ${status})` : ''))
    this.kind = kind
    this.status = status
  }
}

export function errorKindForStatus(status: number): GitHubErrorKind {
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not-found'
  if (status === 409 || status === 422) return 'conflict'
  return 'other'
}

type GhTarget = Pick<Connection, 'owner' | 'repo' | 'branch' | 'path' | 'token'>

function contentsUrl(c: GhTarget): string {
  const path = c.path.split('/').map(encodeURIComponent).join('/')
  return `https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}/contents/${path}`
}

function headers(c: GhTarget): HeadersInit {
  return {
    Authorization: `Bearer ${c.token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
}

async function request(url: string, init: RequestInit): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url, { ...init, cache: 'no-store', referrerPolicy: 'no-referrer' })
  } catch {
    throw new GitHubError('offline', null)
  }
  if (!res.ok) throw new GitHubError(errorKindForStatus(res.status), res.status)
  return res
}

export interface RemoteFile {
  text: string
  sha: string
}

/** Læser filen fra repoet. */
export async function readFile(c: GhTarget): Promise<RemoteFile> {
  const url = `${contentsUrl(c)}?ref=${encodeURIComponent(c.branch)}`
  const res = await request(url, { method: 'GET', headers: headers(c) })
  const body = (await res.json()) as { content?: string; sha?: string; encoding?: string }
  if (typeof body.content !== 'string' || typeof body.sha !== 'string') throw new GitHubError('other', res.status)
  return { text: decodeBase64Utf8(body.content), sha: body.sha }
}

/** Skriver filen. Returnerer den nye sha. */
export async function writeFile(c: GhTarget, text: string, sha: string, message: string): Promise<string> {
  const res = await request(contentsUrl(c), {
    method: 'PUT',
    headers: { ...headers(c), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, content: encodeBase64Utf8(text), sha, branch: c.branch }),
  })
  const body = (await res.json()) as { content?: { sha?: string } }
  const newSha = body.content?.sha
  if (typeof newSha !== 'string') throw new GitHubError('other', res.status)
  return newSha
}

/** Sådan gemmes data altid: læsbare diffs i git. */
export function serialize(data: unknown): string {
  return JSON.stringify(data, null, 2) + '\n'
}
