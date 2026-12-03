import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commitMessage, createSaver, type SaveStatus } from '../saver'

class Conflict extends Error {}

function setup(save: (d: number, m: string[]) => Promise<void>) {
  const statuses: SaveStatus[] = []
  const saver = createSaver<number>({
    delay: 800,
    save,
    onStatus: (s) => statuses.push(s),
    isConflict: (e) => e instanceof Conflict,
  })
  return { saver, statuses }
}

describe('saver', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('debouncer og gemmer kun den nyeste version', async () => {
    const save = vi.fn(async () => {})
    const { saver, statuses } = setup(save)
    saver.schedule(1, 'a')
    await vi.advanceTimersByTimeAsync(500)
    saver.schedule(2, 'b')
    await vi.advanceTimersByTimeAsync(799)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(2, ['a', 'b'])
    expect(statuses.at(-1)).toBe('saved')
    expect(saver.hasPending()).toBe(false)
  })

  it('kun én skrivning ad gangen; ændringer undervejs gemmes bagefter', async () => {
    let release!: () => void
    const save = vi.fn((_d: number) => new Promise<void>((r) => { release = r }))
    const { saver, statuses } = setup(save)
    saver.schedule(1, 'a')
    await vi.advanceTimersByTimeAsync(800)
    expect(save).toHaveBeenCalledTimes(1)
    saver.schedule(2, 'b')
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1)
    release()
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1][0]).toBe(2)
    release()
    await vi.advanceTimersByTimeAsync(1)
    expect(statuses.at(-1)).toBe('saved')
  })

  it('fejl beholder data og kan prøves igen', async () => {
    let fail = true
    const save = vi.fn(async () => { if (fail) throw new Error('net') })
    const { saver, statuses } = setup(save)
    saver.schedule(1, 'a')
    await vi.advanceTimersByTimeAsync(800)
    expect(statuses.at(-1)).toBe('error')
    expect(saver.hasPending()).toBe(true)
    fail = false
    saver.retry()
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenLastCalledWith(1, ['a'])
    expect(statuses.at(-1)).toBe('saved')
  })

  it('konflikt stopper al videre gemning', async () => {
    const save = vi.fn(async () => { throw new Conflict() })
    const { saver, statuses } = setup(save)
    saver.schedule(1, 'a')
    await vi.advanceTimersByTimeAsync(800)
    expect(statuses.at(-1)).toBe('conflict')
    saver.schedule(2, 'b')
    saver.retry()
    await vi.advanceTimersByTimeAsync(2000)
    expect(save).toHaveBeenCalledTimes(1)
  })
})

describe('commitMessage', () => {
  it('samler beskeder', () => {
    expect(commitMessage([])).toBe('Opdatering')
    expect(commitMessage(['A'])).toBe('A')
    expect(commitMessage(['A', 'A'])).toBe('A')
    expect(commitMessage(['A', 'B', 'C'])).toBe('C (+2 ændringer)')
  })
})
