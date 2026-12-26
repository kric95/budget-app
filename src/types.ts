// Datamodel – se PLAN.md afsnit 4. Alle beløb i dette dokument er i KRONER (højst 2 decimaler).
// Engine-funktionerne regner internt i øre (heltal).

export type Month = string // "YYYY-MM"
export type ISODate = string // "YYYY-MM-DD"
export type PersonId = string

export interface BudgetData {
  schemaVersion: 1
  settings: Settings
  categories: Category[]
  posts: Post[]
  pools: Pool[]
  transferLines: TransferLine[]
  transactions: Transaction[]
  corrections: Correction[]
  rules: Rule[]
  dismissedFlags: string[]
  importLog: ImportLogEntry[]
}

export interface Settings {
  householdName: string
  persons: { id: PersonId; name: string }[]
  openingBalance: { month: Month; amount: number }
  importStartDate: ISODate
  transferCutoffDay: number
  minBalanceWarning: number
  exactToleranceKr: number
}

export interface Category {
  id: string
  name: string
  color: string
  order: number
}

export type Schedule = { type: 'monthly' } | { type: 'months'; months: number[] }

export interface AmountVersion {
  from: Month
  monthly: number
  note?: string
}

/** En udgiftspost. Budgettet er altid et MÅNEDLIGT beløb (udglattet). */
export interface Post {
  id: string
  name: string
  categoryId: string
  poolId: string
  schedule: Schedule
  amounts: AmountVersion[]
  flagMode: 'exact' | 'tolerance' | 'none'
  tolerancePct?: number
  archived: boolean
  order: number
  note?: string
  /**
   * Løbende saldo fra denne måned: budget + indbetalinger − træk føres videre fra måned til måned
   * (fx El til bil, hvor ekstra forbrug dækkes af løbende indbetalinger). Tilføjet efter PLAN.md.
   */
  runningFrom?: Month
  /** Første måned med træk (fx nyt lån betalt bagud). Budgettet sparer op før, men der forventes intet træk. */
  chargesFrom?: Month
}

/** En fast aftale om, hvordan en pulje deles på overførselslinjer fra en given måned. */
export interface PoolAnchor {
  from: Month
  amounts: Record<string, number>
  changeShares: Record<PersonId, number>
  roundPersonId: PersonId
  note?: string
}

export interface Pool {
  id: string
  name: string
  defaultLines: Record<PersonId, string>
  anchors: PoolAnchor[]
}

export interface BankVersion {
  from: Month
  amount: number
  note?: string
}

export interface TransferLine {
  id: string
  personId: PersonId
  name: string
  bankAmounts: BankVersion[]
  order: number
}

export type Allocation =
  | { kind: 'post'; postId: string; amount: number; month: Month }
  | { kind: 'transferLine'; lineId: string; amount: number; month: Month }
  | { kind: 'correction'; correctionId: string; amount: number; month: Month }
  | { kind: 'ignore'; amount: number; month: Month; note?: string }

export interface Transaction {
  id: string
  date: ISODate
  amount: number
  text: string
  balance: number | null
  source: 'excel' | 'nordea-csv' | 'manual'
  seq: number
  importId?: string
  allocations: Allocation[]
  status: 'auto' | 'confirmed' | 'needs-review'
  /** Fri tekst: hvad posteringen dækker over (tilføjet efter PLAN.md på Kristoffers ønske). */
  note?: string
}

export interface Correction {
  id: string
  personId: PersonId
  month: Month
  amount: number
  reason: string
  settled: boolean
  createdAt: ISODate
  /**
   * Hvis udligningen dækker en afvigelse i overførslerne for en bestemt måned (fx "for meget i december"
   * eller årsopgørelsen), står måneden her, så årsopgørelsen ikke tæller afvigelsen to gange.
   */
  appliesTo?: Month
}

export type RuleTarget =
  | { kind: 'post'; postId: string }
  | { kind: 'transferLine'; lineId: string }
  | { kind: 'split'; parts: { postId: string; amount: number }[]; remainderPostId: string }
  | { kind: 'ignore' }

export interface Rule {
  id: string
  match: { textContains: string[]; direction: 'in' | 'out'; amountMin?: number; amountMax?: number }
  target: RuleTarget
  source: 'seed' | 'learned' | 'manual'
  createdAt?: ISODate
  /** Udfyld forslaget, men læg posteringen i indbakken til godkendelse (fx når en del skal justeres hver gang). */
  confirm?: boolean
  /** Påmindelse der vises i indbakken, fx "Tilføj El til bil fra Monta". */
  hint?: string
}

export interface ImportLogEntry {
  id: string
  importedAt: string
  fileName: string
  rows: number
  new: number
  duplicates: number
  skipped: number
  autoCategorized: number
  needsReview: number
  firstDate: ISODate | null
  lastDate: ISODate | null
}
