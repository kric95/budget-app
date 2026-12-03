import type { KeyboardEvent } from 'react'

export interface TabItem<K extends string> {
  key: K
  label: string
}

export function Tabs<K extends string>({ items, value, onChange, label }: { items: TabItem<K>[]; value: K; onChange: (k: K) => void; label: string }) {
  const onKey = (e: KeyboardEvent) => {
    const i = items.findIndex((t) => t.key === value)
    if (e.key === 'ArrowRight') onChange(items[(i + 1) % items.length].key)
    if (e.key === 'ArrowLeft') onChange(items[(i - 1 + items.length) % items.length].key)
  }
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          className="tab"
          aria-selected={t.key === value}
          tabIndex={t.key === value ? 0 : -1}
          onClick={() => onChange(t.key)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
