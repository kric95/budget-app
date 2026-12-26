import type { BudgetData, ISODate, Month, PersonId } from '../types'
import { formatOre, toOre, type Ore } from './money'
import { addDays, addMonths, formatDate, formatMonth, monthName, monthNumber, monthOf, monthRange, yearOf } from './months'
import { chargeFactor, expectedCharge, expectedToDate } from './budget'
import { hasAllocation, paid, paidToDate } from './paid'
import { bankAmount, received, sameAmount } from './transfers'
import { expectedTransfer, poolControlIssues } from './pools'
import { csvTransactions, expectedDate, forecast, importStartMonth, latestCsvDate, postTiming } from './balance'
import { previewPostChange } from './changes'

export type FlagType =
  | 'IMPORT_NEEDED' | 'INBOX' | 'AMOUNT_CHANGED' | 'UNEXPECTED_CHARGE' | 'MISSING_CHARGE'
  | 'TRANSFER_SETUP_MISMATCH' | 'TRANSFER_RECEIVED_DIFFERS' | 'TRANSFER_MISSING' | 'CORRECTION_DUE'
  | 'LOW_BALANCE' | 'POOL_CONTROL' | 'OVER_BUDGET' | 'EARLY_CHARGE'

export type Severity = 'error' | 'action' | 'warning' | 'info'

export type FlagAction =
  | { kind: 'navigate'; path: string }
  | { kind: 'dismiss'; key: string }
  | { kind: 'changeWizard'; postId: string; /** Udeladt = nuværende beløb */ newMonthly?: Ore; from: Month }
  | { kind: 'moveAllocations'; postId: string; from: Month; to: Month }
  | { kind: 'bankUpdate'; lineId: string; amount: Ore; from: Month }
  | { kind: 'settleCorrection'; correctionId: string }
  | { kind: 'anchorEditor'; poolId: string; from: Month }
  | { kind: 'paymentChange'; postId: string; lastMonth: Month; dismissKey?: string }
  | { kind: 'moveTxAllocation'; txId: string; index: number; to: Month; label: string }

export interface Flag {
  key: string
  type: FlagType
  severity: Severity
  title: string
  body: string
  primary?: { label: string; action: FlagAction }
  secondary?: { label: string; action: FlagAction }
  /** Tredje mulighed, vist som link. */
  extra?: { label: string; action: FlagAction }
  personId?: PersonId
  /** Til sortering. */
  month?: Month
}

export interface Viewer {
  role: 'admin' | 'viewer'
  personId: PersonId
}

const ORDER: Record<Severity, number> = { error: 0, action: 1, warning: 2, info: 3 }

/** "Ida" → "Idas", "Lars" → "Lars'". */
export function possessive(name: string): string {
  return /[sxz]$/i.test(name) ? `${name}'` : `${name}s`
}

/** Handlingslisten – PLAN.md 7. LOW_BALANCE kommer med prognosen i Fase 6. */
export function computeFlags(data: BudgetData, today: ISODate, viewer: Viewer): Flag[] {
  const cur = monthOf(today)
  const next = addMonths(cur, 1)
  const curYear = yearOf(cur)
  const mLabel = (m: Month) => (yearOf(m) === curYear ? monthName(m) : formatMonth(m))
  const person = (id: string) => data.settings.persons.find((p) => p.id === id)?.name ?? id
  const startM = importStartMonth(data)
  const lastTx = latestCsvDate(data)
  const csv = csvTransactions(data)
  const firstCsv = csv[0]?.date ?? null
  const flags: Flag[] = []
  const dismiss = (key: string) => ({ kind: 'dismiss', key }) as const

  // 1. IMPORT_NEEDED
  const lastImport = data.importLog.at(-1)
  if (!lastImport || addDays(lastImport.importedAt.slice(0, 10), 14) < today) {
    const key = `IMPORT_NEEDED:${lastImport?.id ?? 'none'}`
    flags.push({
      key, type: 'IMPORT_NEEDED', severity: 'warning',
      title: 'Hent nye posteringer fra Nordea',
      body: lastTx ? `Seneste postering er fra ${formatDate(lastTx)}.` : 'Der er ikke importeret noget endnu.',
      primary: { label: 'Importér CSV', action: { kind: 'navigate', path: '/import' } },
    })
  }

  // 2. INBOX
  const inbox = data.transactions.filter((t) => t.status === 'needs-review').length
  if (inbox > 0) {
    flags.push({
      key: 'INBOX', type: 'INBOX', severity: 'action',
      title: inbox === 1 ? '1 postering mangler kategori' : `${inbox} posteringer mangler kategori`,
      body: 'Appen kunne ikke selv placere dem. Når du har valgt, husker den det til næste gang.',
      primary: { label: 'Gennemgå', action: { kind: 'navigate', path: '/indbakke' } },
    })
  }

  // Måneder med post-allocations fra importstart
  const postMonths = new Map<string, Set<Month>>()
  for (const tx of data.transactions)
    for (const a of tx.allocations)
      if (a.kind === 'post' && a.month >= startM) {
        if (!postMonths.has(a.postId)) postMonths.set(a.postId, new Set())
        postMonths.get(a.postId)!.add(a.month)
      }

  for (const post of data.posts) {
    const months = [...(postMonths.get(post.id) ?? [])].sort()
    for (const m of months) {
      const exp = expectedCharge(post, m)
      // 4. UNEXPECTED_CHARGE
      if (exp === 0) {
        const target = [-1, 1, -2, 2].map((d) => addMonths(m, d)).find((mm) => expectedCharge(post, mm) > 0 && !hasAllocation(data, post.id, mm))
        const key = `UNEXPECTED_CHARGE:${post.id}:${m}`
        flags.push({
          key, type: 'UNEXPECTED_CHARGE', severity: 'warning', month: m,
          title: `${post.name} blev trukket i ${mLabel(m)} – der var ikke forventet træk`,
          body: target
            ? `Næste forventede træk er i ${mLabel(target)}. Hører det til dér, så flyt det. Er betalingen ændret (ny frekvens eller nyt beløb), så opret en ny betalingsaftale.`
            : 'Tjek om trækket hører til en anden måned. Er betalingen ændret (ny frekvens eller nyt beløb), så opret en ny betalingsaftale.',
          primary: target ? { label: `Flyt til ${mLabel(target)}`, action: { kind: 'moveAllocations', postId: post.id, from: m, to: target } } : undefined,
          secondary: { label: 'Det er korrekt', action: dismiss(key) },
          extra: { label: 'Er betalingsaftalen ændret (fx lån omlagt)?', action: { kind: 'paymentChange', postId: post.id, lastMonth: m, dismissKey: key } },
        })
        continue
      }
      // 3. AMOUNT_CHANGED
      if (post.flagMode === 'none') continue
      const got = paid(data, post.id, m)
      const diff = got - exp
      const over =
        post.flagMode === 'exact'
          ? Math.abs(diff) > toOre(data.settings.exactToleranceKr)
          : Math.abs(diff) > (exp * (post.tolerancePct ?? 0)) / 100
      if (!over) continue
      const newMonthly = Math.round(got / chargeFactor(post))
      let affected = ''
      try {
        const p = previewPostChange(data, post.id, newMonthly, m, { mode: 'rule' })
        const lines = p.lines.filter((l) => l.after !== l.before)
        if (lines.length)
          affected = ` og ${lines.map((l) => {
            const line = data.transferLines.find((x) => x.id === l.lineId)!
            return `${possessive(person(l.personId))} overførsel '${line.name}'`
          }).join(' og ')}`
      } catch { /* ingen aftale – ingen linjer */ }
      const key = `AMOUNT_CHANGED:${post.id}:${m}`
      flags.push({
        key, type: 'AMOUNT_CHANGED', severity: 'action', month: m,
        title: `${post.name} trak ${formatOre(got)} – budget ${formatOre(exp)}`,
        body: `${formatOre(Math.abs(diff))} ${diff > 0 ? 'mere' : 'mindre'} i ${mLabel(m)}. Er det varigt, skal budgettet${affected} rettes.`,
        primary: { label: 'Opdater budget', action: { kind: 'changeWizard', postId: post.id, newMonthly, from: m } },
        secondary: { label: 'Kun denne gang', action: dismiss(key) },
      })
    }

    // EARLY_CHARGE: to træk i samme måned, og næste måned mangler – det sidste er trukket før tid
    for (const m of months) {
      const allocs = data.transactions.flatMap((tx) =>
        tx.allocations.map((a, index) => ({ tx, a, index })).filter((x) => x.a.kind === 'post' && x.a.postId === post.id && x.a.month === m),
      )
      if (allocs.length < 2) continue
      const nextM = addMonths(m, 1)
      if (expectedCharge(post, nextM) === 0 || hasAllocation(data, post.id, nextM)) continue
      const last = allocs.sort((x, y) => (x.tx.date === y.tx.date ? x.tx.seq - y.tx.seq : x.tx.date < y.tx.date ? -1 : 1)).at(-1)!
      if (Number(last.tx.date.slice(8, 10)) < 24) continue
      const key = `EARLY_CHARGE:${last.tx.id}`
      flags.push({
        key, type: 'EARLY_CHARGE', severity: 'warning', month: m,
        title: `${post.name} er trukket to gange i ${mLabel(m)} – det sidste (${formatDate(last.tx.date)}) hører nok til ${mLabel(nextM)}`,
        body: `Betalinger trækkes ofte før tid, når den 1. falder i en weekend. Der er intet træk i ${mLabel(nextM)} endnu.`,
        primary: { label: `Flyt til ${mLabel(nextM)}`, action: { kind: 'moveTxAllocation', txId: last.tx.id, index: last.index, to: nextM, label: post.name } },
        secondary: { label: 'Det er korrekt', action: dismiss(key) },
      })
    }

    // 5. MISSING_CHARGE
    if (!post.archived && post.flagMode !== 'none' && firstCsv && lastTx) {
      const t = postTiming(data, post.id)
      if (t) {
        for (const m of monthRange(startM, cur)) {
          const exp = expectedCharge(post, m)
          if (exp === 0 || hasAllocation(data, post.id, m)) continue
          // Kun træk, hvis forventede dato ligger inden for den importerede periode (+3 dages margin)
          const exp0 = expectedDate(m, t)
          const due = addDays(exp0, 3)
          if (exp0 < firstCsv || due > lastTx) continue
          const key = `MISSING_CHARGE:${post.id}:${m}`
          flags.push({
            key, type: 'MISSING_CHARGE', severity: 'warning', month: m,
            title: `Forventet træk mangler: ${post.name} (${mLabel(m)}, ca. ${formatOre(exp)})`,
            body: `Det plejer at komme omkring den ${t.day}. Er det trukket under en anden tekst, så ret kategorien. Er aftalen ændret eller stoppet, så opret en ny betalingsaftale.`,
            primary: { label: 'Se posteringer', action: { kind: 'navigate', path: '/posteringer' } },
            secondary: { label: 'Afvis', action: dismiss(key) },
            extra: { label: 'Er betalingsaftalen ændret?', action: { kind: 'paymentChange', postId: post.id, lastMonth: addMonths(m, -1), dismissKey: key } },
          })
        }
      }
    }
  }

  for (const line of [...data.transferLines].sort((a, b) => a.order - b.order)) {
    const who = person(line.personId)
    // 6. TRANSFER_SETUP_MISMATCH
    for (const m of [cur, next]) {
      const exp = expectedTransfer(data, line.id, m)
      const bank = bankAmount(line, m)
      if (sameAmount(data, exp, bank)) continue
      const own = line.personId === viewer.personId
      flags.push({
        key: `TRANSFER_SETUP_MISMATCH:${line.id}:${m}:${exp}`, type: 'TRANSFER_SETUP_MISMATCH', severity: 'action', month: m,
        personId: line.personId,
        title: own
          ? `Ret din overførsel '${line.name}' til ${formatOre(exp)} fra ${mLabel(m)}`
          : `${who} skal rette '${line.name}' til ${formatOre(exp)} fra ${mLabel(m)}`,
        body: `Sat op i banken: ${formatOre(bank)} (${formatOre(Math.abs(exp - bank))} for ${exp > bank ? 'lidt' : 'meget'}).`,
        primary: { label: 'Rettet i banken', action: { kind: 'bankUpdate', lineId: line.id, amount: exp, from: m } },
        secondary: { label: 'Vis beregning', action: { kind: 'navigate', path: '/overforsler' } },
      })
      break
    }
    // 7. TRANSFER_RECEIVED_DIFFERS
    for (const m of [addMonths(cur, -1), cur]) {
      const rec = received(data, line.id, m)
      const bank = bankAmount(line, m)
      if (rec === null || sameAmount(data, rec, bank)) continue
      const key = `TRANSFER_RECEIVED_DIFFERS:${line.id}:${m}`
      flags.push({
        key, type: 'TRANSFER_RECEIVED_DIFFERS', severity: 'warning', month: m, personId: line.personId,
        title: `${possessive(who)} overførsel '${line.name}' for ${mLabel(m)} var ${formatOre(rec)} – sat op: ${formatOre(bank)}`,
        body: `${formatOre(Math.abs(rec - bank))} for ${rec < bank ? 'lidt' : 'meget'}. Er beløbet i banken ændret, så opdatér det.`,
        primary: { label: `Opdater "sat op" fra ${mLabel(m)}`, action: { kind: 'bankUpdate', lineId: line.id, amount: rec, from: m } },
        secondary: { label: 'Engangsafvigelse', action: dismiss(key) },
      })
    }
    // 8. TRANSFER_MISSING
    if (Number(today.slice(8, 10)) >= 5 && bankAmount(line, cur) > 0 && received(data, line.id, cur) === null && lastTx && lastTx >= `${cur}-05`) {
      const key = `TRANSFER_MISSING:${line.id}:${cur}`
      flags.push({
        key, type: 'TRANSFER_MISSING', severity: 'warning', month: cur, personId: line.personId,
        title: `${possessive(who)} overførsel '${line.name}' for ${mLabel(cur)} er ikke kommet ind`,
        body: `Forventet ${formatOre(bankAmount(line, cur))}. Seneste import går til ${formatDate(lastTx)}.`,
        secondary: { label: 'Afvis', action: dismiss(key) },
      })
    }
  }

  // 9. CORRECTION_DUE
  for (const c of data.corrections) {
    if (c.settled || c.month > next) continue
    const payout = c.amount < 0
    flags.push({
      key: `CORRECTION_DUE:${c.id}`, type: 'CORRECTION_DUE', severity: 'action', month: c.month, personId: c.personId,
      title: payout
        ? `Udbetal ${formatOre(Math.abs(toOre(c.amount)))} til ${person(c.personId)} fra budgetkontoen i ${mLabel(c.month)}`
        : `${person(c.personId)} skal overføre ${formatOre(toOre(c.amount))} ekstra i ${mLabel(c.month)}`,
      body: payout ? `${c.reason}. Overfør beløbet i netbanken – når det dukker op i en import, kobles det automatisk.` : c.reason,
      primary: { label: payout ? 'Markér som udbetalt' : 'Markér som afregnet', action: { kind: 'settleCorrection', correctionId: c.id } },
      secondary: { label: 'Se udligninger', action: { kind: 'navigate', path: '/overforsler' } },
    })
  }

  // 10. LOW_BALANCE (prognosens laveste punkt de næste 90 dage)
  const fc = forecast(data, today, 90)
  if (fc && fc.min.balance < toOre(data.settings.minBalanceWarning)) {
    const neg = fc.min.balance < 0
    flags.push({
      key: `LOW_BALANCE:${fc.min.date}`, type: 'LOW_BALANCE', severity: neg ? 'error' : 'warning', month: monthOf(fc.min.date),
      title: `Saldoen ventes at falde til ${formatOre(fc.min.balance)} den ${formatDate(fc.min.date)}`,
      body: neg
        ? 'Kontoen kan gå i minus. Tjek om et forventet træk allerede er betalt (fx i en anden måned), eller sæt et ekstra beløb ind.'
        : `Det er under advarselsgrænsen på ${formatOre(toOre(data.settings.minBalanceWarning))}.`,
      primary: { label: 'Se saldo', action: { kind: 'navigate', path: '/saldo' } },
    })
  }

  // 11. POOL_CONTROL
  for (const issue of poolControlIssues(data)) {
    const pool = data.pools.find((p) => p.id === issue.poolId)!
    flags.push({
      key: `POOL_CONTROL:${issue.poolId}:${issue.from}:${issue.diff}`, type: 'POOL_CONTROL', severity: 'error', month: issue.from,
      title: `Fordelingen for ${pool.name} passer ikke med budgettet fra ${formatMonth(issue.from)} (${issue.diff < 0 ? 'mangler' : 'for meget:'} ${formatOre(Math.abs(issue.diff))})`,
      body: 'Aftalens beløb skal tilsammen give puljens budget. Ret aftalen, så overførslerne bliver rigtige.',
      primary: { label: 'Ret aftale', action: { kind: 'anchorEditor', poolId: issue.poolId, from: issue.from } },
    })
  }

  // 12. OVER_BUDGET
  if (monthNumber(cur) >= 3) {
    for (const post of data.posts) {
      if (post.archived) continue
      const exp = expectedToDate(post, cur)
      const got = paidToDate(data, post, cur)
      if (got - exp <= Math.max(exp * 0.1, 10000)) continue
      const key = `OVER_BUDGET:${post.id}:${curYear}`
      flags.push({
        key, type: 'OVER_BUDGET', severity: 'info', month: cur,
        title: `${post.name}: trukket ${formatOre(got)} – forventet ${formatOre(exp)} til dato`,
        body: `${formatOre(got - exp)} mere end budgettet i ${curYear}.`,
        primary: { label: 'Ret budget', action: { kind: 'changeWizard', postId: post.id, from: next } },
        secondary: { label: 'Afvis', action: dismiss(key) },
      })
    }
  }

  let out = flags.filter((f) => !data.dismissedFlags.includes(f.key))
  if (viewer.role === 'viewer') out = viewerFlags(data, out, viewer, mLabel)
  return out.sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || (a.month ?? '').localeCompare(b.month ?? ''))
}

/** Ida-visning: kun egne overførsels-flag, i du-form og uden knapper. */
function viewerFlags(data: BudgetData, flags: Flag[], viewer: Viewer, mLabel: (m: Month) => string): Flag[] {
  const keep: FlagType[] = ['TRANSFER_SETUP_MISMATCH', 'TRANSFER_RECEIVED_DIFFERS', 'TRANSFER_MISSING', 'CORRECTION_DUE']
  return flags
    .filter((f) => keep.includes(f.type) && f.personId === viewer.personId)
    .map((f) => {
      const [, lineId, m] = f.key.split(':')
      const line = data.transferLines.find((l) => l.id === lineId)
      let title = f.title
      if (f.type === 'TRANSFER_SETUP_MISMATCH' && line) title = `Din overførsel '${line.name}' skal være ${formatOre(expectedTransfer(data, line.id, m))} fra ${mLabel(m)}`
      if (f.type === 'TRANSFER_RECEIVED_DIFFERS' && line) title = `Din overførsel '${line.name}' for ${mLabel(m)} var ${formatOre(received(data, line.id, m) ?? 0)} – sat op: ${formatOre(bankAmount(line, m))}`
      if (f.type === 'TRANSFER_MISSING' && line) title = `Din overførsel '${line.name}' for ${mLabel(m)} er ikke kommet ind endnu`
      if (f.type === 'CORRECTION_DUE') {
        const c = data.corrections.find((x) => `CORRECTION_DUE:${x.id}` === f.key)
        if (c) title = c.amount < 0
          ? `Du får ${formatOre(Math.abs(toOre(c.amount)))} udbetalt fra budgetkontoen i ${mLabel(c.month)}`
          : `Du skal overføre ${formatOre(toOre(c.amount))} ekstra i ${mLabel(c.month)}`
      }
      return { ...f, title, primary: undefined, secondary: undefined }
    })
}
