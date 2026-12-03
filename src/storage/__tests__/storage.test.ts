import { afterEach, describe, expect, it, vi } from 'vitest'
import { decodeBase64Utf8, encodeBase64Utf8 } from '../base64'
import { GitHubError, readFile, serialize, writeFile } from '../github'

const conn = { owner: 'ejer', repo: 'data', branch: 'main', path: 'data/budget.json', token: 'HEMMELIGT-TOKEN' }

describe('base64', () => {
  it('runder æ, ø, å og emoji', () => {
    const s = 'Boliglån · Bil – afbetaling · Ærø Øst Åbo 💸'
    expect(decodeBase64Utf8(encodeBase64Utf8(s))).toBe(s)
  })
  it('tåler linjeskift som GitHub sender', () => {
    const b64 = encodeBase64Utf8('x'.repeat(200) + 'æøå')
    const wrapped = b64.replace(/(.{60})/g, '$1\n')
    expect(decodeBase64Utf8(wrapped)).toBe('x'.repeat(200) + 'æøå')
  })
  it('store filer (> 0x8000 bytes)', () => {
    const s = 'æ'.repeat(70000)
    expect(decodeBase64Utf8(encodeBase64Utf8(s))).toBe(s)
  })
})

describe('github', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('læser med de rigtige headers, uden token i URL', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ content: encodeBase64Utf8('{"a":"å"}'), sha: 'abc' }), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const r = await readFile(conn)
    expect(r).toEqual({ text: '{"a":"å"}', sha: 'abc' })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.github.com/repos/ejer/data/contents/data/budget.json?ref=main')
    expect(url).not.toContain('HEMMELIGT')
    expect(init.cache).toBe('no-store')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer HEMMELIGT-TOKEN')
    expect((init.headers as Record<string, string>)['X-GitHub-Api-Version']).toBe('2022-11-28')
  })

  it('skriver med sha, branch og base64-indhold og returnerer ny sha', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ content: { sha: 'ny' } }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const sha = await writeFile(conn, serialize({ navn: 'Ærø' }), 'gammel', 'Test: æ')
    expect(sha).toBe('ny')
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.method).toBe('PUT')
    const body = JSON.parse(init.body as string)
    expect(body).toMatchObject({ sha: 'gammel', branch: 'main', message: 'Test: æ' })
    expect(decodeBase64Utf8(body.content)).toBe('{\n  "navn": "Ærø"\n}\n')
  })

  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [409, 'conflict'],
    [422, 'conflict'],
    [500, 'other'],
  ])('HTTP %i → %s, uden token i beskeden', async (status, kind) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status })))
    const e = await readFile(conn).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(GitHubError)
    expect((e as GitHubError).kind).toBe(kind)
    expect((e as GitHubError).message).not.toContain('HEMMELIGT')
  })

  it('netværksfejl → offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const e = await readFile(conn).catch((x: unknown) => x)
    expect((e as GitHubError).kind).toBe('offline')
  })
})
