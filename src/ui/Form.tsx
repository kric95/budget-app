import { useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { formatKr, parseDanishNumber } from '../engine/money'

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string
  hint?: ReactNode
  error?: string | null
  onChange?: (value: string) => void
  action?: ReactNode
}

export function TextField({ label, hint, error, onChange, action, className, ...rest }: FieldProps) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">{label}</label>
      <div className={action ? 'input-wrap' : undefined}>
        <input
          id={id}
          className={['input', className].filter(Boolean).join(' ')}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint || error ? `${id}-d` : undefined}
          onChange={(e) => onChange?.(e.target.value)}
          {...rest}
        />
        {action && <span className="input-action">{action}</span>}
      </div>
      {(error || hint) && <div id={`${id}-d`} className={error ? 'field-error' : 'field-hint'}>{error || hint}</div>}
    </div>
  )
}

interface MoneyProps {
  label: string
  value: number | null
  onChange: (kr: number | null) => void
  hint?: ReactNode
  error?: string | null
  allowNegative?: boolean
  autoFocus?: boolean
}

/** Beløbsfelt der accepterer dansk og engelsk skrivemåde (parseDanishNumber). */
export function MoneyField({ label, value, onChange, hint, error, allowNegative, autoFocus }: MoneyProps) {
  const id = useId()
  const fmt = (v: number | null) => (v === null ? '' : formatKr(v, { noUnit: true }))
  const [text, setText] = useState(fmt(value))
  const [focused, setFocused] = useState(false)
  const [invalid, setInvalid] = useState(false)
  useEffect(() => {
    if (!focused) setText(fmt(value))
  }, [value, focused])
  const err = error ?? (invalid ? 'Skriv et beløb, fx 1.234,50' : null)
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">{label}</label>
      <div className="input-wrap">
        <input
          id={id}
          className="input num"
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          value={text}
          aria-invalid={err ? true : undefined}
          aria-describedby={err || hint ? `${id}-d` : undefined}
          onFocus={() => setFocused(true)}
          onChange={(e) => {
            setText(e.target.value)
            const n = parseDanishNumber(e.target.value)
            const ok = e.target.value.trim() === '' || (n !== null && (allowNegative || n >= 0))
            setInvalid(!ok)
            onChange(ok && n !== null ? n : null)
          }}
          onBlur={() => {
            setFocused(false)
            if (!invalid) setText(fmt(value))
          }}
        />
        <span className="suffix">kr.</span>
      </div>
      {(err || hint) && <div id={`${id}-d`} className={err ? 'field-error' : 'field-hint'}>{err || hint}</div>}
    </div>
  )
}

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

export interface RadioOption<V extends string> {
  value: V
  label: ReactNode
  description?: ReactNode
}

export function RadioGroup<V extends string>({ legend, options, value, onChange, name }: {
  legend: string
  options: RadioOption<V>[]
  value: V | null
  onChange: (v: V) => void
  name?: string
}) {
  const auto = useId()
  return (
    <fieldset className="radio-group">
      <legend>{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="radio-option">
          <input type="radio" name={name ?? auto} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>
            <div>{o.label}</div>
            {o.description && <div className="desc">{o.description}</div>}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
