import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, X } from 'lucide-react'

interface ToastItem { id: number; text: string; action?: { label: string; onClick: () => void } }
type Show = (text: string, action?: ToastItem['action']) => void

const ToastCtx = createContext<Show>(() => {})

export function useToast(): Show {
  return useContext(ToastCtx)
}

/** Toast nederst til højre, forsvinder efter 4 sek. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const next = useRef(1)
  const remove = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), [])
  const show = useCallback<Show>(
    (text, action) => {
      const id = next.current++
      setItems((xs) => [...xs.slice(-2), { id, text, action }])
      setTimeout(() => remove(id), Math.max(4000, Math.min(9000, text.length * 70)))
    },
    [remove],
  )
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div className="toast" key={t.id}>
            <CheckCircle2 size={18} aria-hidden style={{ color: 'var(--success)' }} />
            <span style={{ flex: 1 }}>{t.text}</span>
            {t.action && (
              <button className="btn btn-sm btn-secondary" onClick={() => { t.action!.onClick(); remove(t.id) }}>
                {t.action.label}
              </button>
            )}
            <button className="btn btn-ghost icon-btn" style={{ color: '#fff', width: 28, height: 28 }} onClick={() => remove(t.id)} aria-label="Luk besked">
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
