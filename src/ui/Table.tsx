import type { ReactNode } from 'react'
import { InfoTip, type GlossaryTerm } from './InfoTip'

export interface Column<T> {
  key: string
  header: string
  align?: 'left' | 'right'
  render: (row: T) => ReactNode
  /** Skjul i mobilens kortliste. */
  hideOnMobile?: boolean
  /** Forklaring (ⓘ) ved overskriften. */
  info?: GlossaryTerm
}

interface TableProps<T> {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  onRowClick?: (row: T) => void
  /** Overskrift i mobilens kort (standard: første kolonne). */
  mobileTitle?: (row: T) => ReactNode
  empty?: ReactNode
  caption?: string
}

/** Tabel på desktop, kortliste på mobil (< 768 px). */
export function Table<T>({ columns, rows, rowKey, onRowClick, mobileTitle, empty, caption }: TableProps<T>) {
  if (rows.length === 0 && empty) return <>{empty}</>
  const [first, ...rest] = columns
  return (
    <div className="table-responsive">
      <div className="table-wrap">
        <table className="table">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={c.align === 'right' ? 'r' : undefined} scope="col">{c.header}{c.info && <InfoTip term={c.info} />}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={rowKey(r)}
                className={onRowClick ? 'clickable' : undefined}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(r) : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className={c.align === 'right' ? 'r' : undefined}>{c.render(r)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card-list">
        {rows.map((r) => (
          <div
            key={rowKey(r)}
            className="item"
            onClick={onRowClick ? () => onRowClick(r) : undefined}
            role={onRowClick ? 'button' : undefined}
            tabIndex={onRowClick ? 0 : undefined}
            onKeyDown={onRowClick ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onRowClick(r)) : undefined}
          >
            <strong>{mobileTitle ? mobileTitle(r) : first.render(r)}</strong>
            {(mobileTitle ? columns : rest)
              .filter((c) => !c.hideOnMobile)
              .map((c) => (
                <div className="kv" key={c.key}>
                  <span>{c.header}</span>
                  <span className={c.align === 'right' ? 'num' : undefined}>{c.render(r)}</span>
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  )
}
