import { useSyncExternalStore } from 'react'

/** Aktuel sti fra location.hash, fx "#/budget" → "/budget". */
export function currentPath(): string {
  const h = window.location.hash.replace(/^#/, '')
  const p = h.split('?')[0]
  return p.startsWith('/') ? p : '/'
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function useRoute(): string {
  return useSyncExternalStore(subscribe, currentPath, () => '/')
}

export function navigate(path: string): void {
  const target = '#' + (path.startsWith('/') ? path : '/' + path)
  if (window.location.hash !== target) window.location.hash = target
}
