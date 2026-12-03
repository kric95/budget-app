import { useId, useMemo, useRef, useState, type ReactNode } from 'react'

export interface ComboOption {
  value: string
  label: string
  group?: string
  prefix?: ReactNode
  hint?: string
}

interface Props {
  options: ComboOption[]
  value: string | null
  onChange: (value: string) => void
  placeholder?: string
  label: string
  hideLabel?: boolean
}

/** Søgbar, grupperet liste. Pil op/ned, Enter vælger, Esc lukker. */
export function Combobox({ options, value, onChange, placeholder = 'Søg…', label, hideLabel }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const selected = options.find((o) => o.value === value)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? options.filter((o) => o.label.toLowerCase().includes(q) || o.group?.toLowerCase().includes(q)) : options
  }, [options, query])

  const pick = (o: ComboOption) => {
    onChange(o.value)
    setOpen(false)
    setQuery('')
  }

  let lastGroup: string | undefined
  return (
    <div className="combo field">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'field-label'}>{label}</label>
      <input
        id={id}
        ref={inputRef}
        className="input"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && filtered[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        placeholder={selected ? selected.label : placeholder}
        value={open ? query : selected?.label ?? ''}
        onFocus={() => { setOpen(true); setActive(0) }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, filtered.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
          else if (e.key === 'Enter' && open && filtered[active]) { e.preventDefault(); pick(filtered[active]) }
          else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) }
        }}
      />
      {open && (
        <ul className="combo-list" id={`${id}-list`} role="listbox" aria-label={label}>
          {filtered.length === 0 && <li className="combo-empty">Ingen resultater</li>}
          {filtered.map((o, i) => {
            const header = o.group && o.group !== lastGroup ? o.group : null
            lastGroup = o.group
            return (
              <li key={o.value} role="presentation">
                {header && <div className="combo-group">{header}</div>}
                <div
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className="combo-option"
                  onMouseDown={(e) => { e.preventDefault(); pick(o) }}
                  onMouseEnter={() => setActive(i)}
                >
                  {o.prefix}
                  <span style={{ flex: 1 }}>{o.label}</span>
                  {o.hint && <span className="small muted num">{o.hint}</span>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
