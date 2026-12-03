/**
 * Gemmekø: debounce, kun én skrivning ad gangen, og gem igen bagefter hvis der kom flere ændringer.
 * Ren logik uden React, så den kan testes. Se PLAN.md 9.3.
 */
export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'

export interface SaverOptions<T> {
  delay: number
  /** Skriver data og returnerer intet; kaster ved fejl. */
  save: (data: T, messages: string[]) => Promise<void>
  onStatus: (s: SaveStatus, error?: unknown) => void
  isConflict: (e: unknown) => boolean
}

export interface Saver<T> {
  /** Ny version af data er klar til at blive gemt. */
  schedule: (data: T, message: string) => void
  /** Prøv igen efter fejl (gemmer straks). */
  retry: () => void
  /** Er der ugemte ændringer? */
  hasPending: () => boolean
  dispose: () => void
}

export function createSaver<T>(opts: SaverOptions<T>): Saver<T> {
  let latest: T | null = null
  let messages: string[] = []
  let timer: ReturnType<typeof setTimeout> | null = null
  let inFlight = false
  let blocked = false // efter konflikt gemmes der aldrig igen
  let disposed = false

  const run = async () => {
    timer = null
    if (inFlight || blocked || disposed || latest === null) return
    const data = latest
    const msgs = messages
    latest = null
    messages = []
    inFlight = true
    opts.onStatus('saving')
    try {
      await opts.save(data, msgs)
      inFlight = false
      if (disposed) return
      if (latest !== null) {
        opts.onStatus('dirty')
        timer = setTimeout(run, 0)
      } else {
        opts.onStatus('saved')
      }
    } catch (e) {
      inFlight = false
      if (disposed) return
      if (opts.isConflict(e)) {
        blocked = true
        opts.onStatus('conflict', e)
        return
      }
      // Behold de ugemte data (nyeste vinder) og vis fejl.
      if (latest === null) latest = data
      messages = [...msgs, ...messages]
      opts.onStatus('error', e)
    }
  }

  return {
    schedule(data, message) {
      if (blocked || disposed) return
      latest = data
      messages.push(message)
      opts.onStatus(inFlight ? 'saving' : 'dirty')
      if (timer) clearTimeout(timer)
      if (!inFlight) timer = setTimeout(run, opts.delay)
    },
    retry() {
      if (timer) clearTimeout(timer)
      timer = setTimeout(run, 0)
    },
    hasPending: () => latest !== null || inFlight,
    dispose() {
      disposed = true
      if (timer) clearTimeout(timer)
    },
  }
}

/** Én kort commit-besked ud fra de samlede ændringer. */
export function commitMessage(messages: string[]): string {
  const uniq = [...new Set(messages)]
  if (uniq.length === 0) return 'Opdatering'
  if (uniq.length === 1) return uniq[0]
  return `${uniq[uniq.length - 1]} (+${uniq.length - 1} ændringer)`
}
