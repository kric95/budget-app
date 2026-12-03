/** 32-bit FNV-1a som 8 hex-tegn. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5
  const bytes = new TextEncoder().encode(s)
  for (const b of bytes) {
    h ^= b
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** Nyt tilfældigt id med præfiks, fx "c-3f9a1b2c". */
export function newId(prefix: string): string {
  const rnd =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(16).slice(2, 12)
  return `${prefix}-${rnd}`
}
