/** Penge: internt regnes der i øre (heltal). Se PLAN.md 5.1. */
export type Ore = number

const MINUS = '−'

/** Kroner → øre. Runder først til 2 decimaler for at undgå float-støj. */
export function toOre(kr: number): Ore {
  return Math.round(Number(kr.toFixed(2)) * 100) + 0 // + 0 fjerner -0
}

/** Øre → kroner. */
export function fromOre(o: Ore): number {
  return o / 100
}

/** Runder øre til hele kroner, halvt væk fra nul (som Excels ROUND). */
export function roundKrOre(o: Ore): Ore {
  return Math.sign(o) * Math.floor((Math.abs(o) + 50) / 100) * 100 + 0
}

const fmt0 = new Intl.NumberFormat('da-DK', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
const fmt2 = new Intl.NumberFormat('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface FormatKrOptions {
  /** Vis altid fortegn: "+35 kr." / "−35 kr." */
  sign?: boolean
  /** Udelad " kr." */
  noUnit?: boolean
}

/** Dansk beløbsformat: "19.611 kr.", "2.539,32 kr.". Negative tal vises med ægte minus (U+2212). */
export function formatKr(kr: number, opts: FormatKrOptions = {}): string {
  const o = toOre(kr)
  const abs = Math.abs(o)
  const body = abs % 100 === 0 ? fmt0.format(abs / 100) : fmt2.format(abs / 100)
  const sign = o < 0 ? MINUS : opts.sign && o > 0 ? '+' : ''
  return sign + body + (opts.noUnit ? '' : ' kr.')
}

/** Samme som formatKr, men tager øre. */
export function formatOre(o: Ore, opts?: FormatKrOptions): string {
  return formatKr(fromOre(o), opts)
}

/**
 * Læser et beløb skrevet på dansk eller engelsk: "1.234,56", "1234,56", "1234.56", "−12", "1.234".
 * Returnerer null, hvis teksten ikke er et tal.
 */
export function parseDanishNumber(s: string): number | null {
  let t = s
    .trim()
    .replace(/kr\.?$/i, '')
    .replace(/[\s ]/g, '')
    .replace(/[−–]/g, '-')
  if (t.startsWith('+')) t = t.slice(1)
  if (t === '' || t === '-') return null
  if (t.includes(',')) {
    t = t.replace(/\./g, '').replace(',', '.')
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) {
    // "1.234" eller "1.234.567" = tusindtalspunktummer
    t = t.replace(/\./g, '')
  }
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n + 0 : null
}
