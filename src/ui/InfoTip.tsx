import { useEffect, useId, useRef, useState } from 'react'
import { Info } from 'lucide-react'

/** Forklaringer af ordene i appen (PLAN.md 4.2). */
export const GLOSSARY = {
  'Skal være': 'Det beløb, overførslen skal være ifølge budgettet og jeres aftaler om fordeling.',
  'Sat op i banken': 'Den faste overførsel, der faktisk er oprettet i netbanken lige nu.',
  Modtaget: 'Det beløb, der er set i en importeret CSV-fil fra Nordea.',
  Antaget: 'Måneden er ikke importeret fra banken, så appen regner med beløbet, der er sat op i banken.',
  Fordeling: 'Hvordan en gruppe udgifter deles mellem jer, fx Bolig eller Streaming.',
  Aftale: 'Faste beløb pr. overførsel fra en bestemt måned. Senere ændringer i budgettet deles efter aftalens regel.',
  Engangsudligning: 'Et ekstra beløb, som én person overfører én bestemt måned (fx for at dække et overforbrug) – eller en udbetaling fra budgetkontoen til personen, hvis der er betalt for meget. De faste overførsler ændres ikke.',
  'Sidste betaling': 'Det beløb, udgiften blev trukket med sidste gang.',
  'Variable udgifter': 'Udgifter der svinger fra måned til måned (fx el). Bruges der mere end budgettet, kan forskellen dækkes med et engangsbeløb næste måned.',
  'Faste betalinger': 'Udgifter med et fast beløb (fx abonnementer og lån). Appen viser, når beløbet ændrer sig.',
} as const

export type GlossaryTerm = keyof typeof GLOSSARY

/** ⓘ der forklarer et ord. Klik eller fokus viser forklaringen. */
export function InfoTip({ term, text }: { term?: GlossaryTerm; text?: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const ref = useRef<HTMLSpanElement>(null)
  const body = text ?? (term ? GLOSSARY[term] : '')
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <span className="infotip" ref={ref}>
      <button
        type="button"
        className="infotip-btn"
        aria-label={`Forklaring${term ? `: ${term}` : ''}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}
      >
        <Info size={14} aria-hidden />
      </button>
      {open && <span role="tooltip" id={id} className="infotip-pop">{term && <strong>{term}: </strong>}{body}</span>}
    </span>
  )
}
