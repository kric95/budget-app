import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Month } from '../types'
import type { FlagAction } from '../engine/flags'
import { useData } from '../state/DataContext'
import { useToday } from '../state/useDerived'
import { dismissFlag, moveAllocations, setAllocationMonth, settleCorrection } from '../state/actions'
import { navigate } from '../router/hashRouter'
import { formatMonthShort } from '../engine/months'
import { useToast } from '../ui'
import { ChangeWizard, type WizardInput } from './ChangeWizard'
import { BankUpdateDialog, type BankUpdateInput } from './BankUpdateDialog'
import { AnchorEditor, type AnchorInput } from './AnchorEditor'
import { CorrectionDialog } from './CorrectionDialog'
import { PaymentChangeDialog, type PaymentChangeInput } from './PaymentChangeDialog'

type Open =
  | { kind: 'wizard'; input: WizardInput }
  | { kind: 'bank'; input: BankUpdateInput }
  | { kind: 'anchor'; input: AnchorInput }
  | { kind: 'correction'; month: Month; initial?: { personId: string; amount: number; reason: string } }
  | { kind: 'payment'; input: PaymentChangeInput }
  | null

interface DialogsApi {
  openWizard: (input: WizardInput) => void
  openBankUpdate: (input: BankUpdateInput) => void
  openAnchorEditor: (input: AnchorInput) => void
  openCorrection: (month: Month, initial?: { personId: string; amount: number; reason: string }) => void
  openPaymentChange: (input: PaymentChangeInput) => void
  runFlagAction: (a: FlagAction) => void
}

const Ctx = createContext<DialogsApi | null>(null)

export function useDialogs(): DialogsApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useDialogs skal bruges inde i DialogsProvider')
  return v
}

/** Samler alle redigeringsdialoger ét sted, så sider og handlingskort kan åbne dem. */
export function DialogsProvider({ children }: { children: ReactNode }) {
  const { data, dispatch } = useData()
  const today = useToday()
  const toast = useToast()
  const [open, setOpen] = useState<Open>(null)
  const close = useCallback(() => setOpen(null), [])

  const runFlagAction = useCallback(
    (a: FlagAction) => {
      switch (a.kind) {
        case 'navigate':
          return navigate(a.path)
        case 'dismiss':
          dispatch({ message: 'Handling afvist', apply: (d) => dismissFlag(d, a.key) })
          return toast('Skjult. Du kan vise afviste handlinger igen under Indstillinger.')
        case 'changeWizard':
          return setOpen({ kind: 'wizard', input: { postId: a.postId, newMonthly: a.newMonthly, from: a.from } })
        case 'moveAllocations': {
          const name = data.posts.find((p) => p.id === a.postId)?.name ?? a.postId
          dispatch({ message: `Flyt: ${name} fra ${formatMonthShort(a.from)} til ${formatMonthShort(a.to)}`, apply: (d) => moveAllocations(d, a.postId, a.from, a.to) })
          return toast(`${name} tæller nu i ${formatMonthShort(a.to)}`)
        }
        case 'bankUpdate':
          return setOpen({ kind: 'bank', input: { lineId: a.lineId, amount: a.amount, from: a.from } })
        case 'settleCorrection':
          dispatch({ message: 'Udligning afregnet', apply: (d) => settleCorrection(d, a.correctionId) })
          return toast('Markeret som afregnet')
        case 'anchorEditor':
          return setOpen({ kind: 'anchor', input: { poolId: a.poolId, from: a.from } })
        case 'moveTxAllocation':
          dispatch({ message: `Flyt: ${a.label} til ${formatMonthShort(a.to)}`, apply: (d) => setAllocationMonth(d, a.txId, a.index, a.to) })
          return toast(`${a.label} tæller nu i ${formatMonthShort(a.to)}`)
        case 'paymentChange':
          return setOpen({ kind: 'payment', input: { postId: a.postId, lastMonth: a.lastMonth, dismissKey: a.dismissKey } })
      }
    },
    [data.posts, dispatch, toast],
  )

  const api = useMemo<DialogsApi>(
    () => ({
      openWizard: (input) => setOpen({ kind: 'wizard', input }),
      openBankUpdate: (input) => setOpen({ kind: 'bank', input }),
      openAnchorEditor: (input) => setOpen({ kind: 'anchor', input }),
      openCorrection: (month, initial) => setOpen({ kind: 'correction', month, initial }),
      openPaymentChange: (input) => setOpen({ kind: 'payment', input }),
      runFlagAction,
    }),
    [runFlagAction],
  )

  return (
    <Ctx.Provider value={api}>
      {children}
      {open?.kind === 'wizard' && <ChangeWizard input={open.input} onClose={close} />}
      {open?.kind === 'bank' && <BankUpdateDialog input={open.input} onClose={close} />}
      {open?.kind === 'anchor' && <AnchorEditor input={open.input} onClose={close} />}
      {open?.kind === 'payment' && <PaymentChangeDialog input={open.input} onClose={close} />}
      {open?.kind === 'correction' && <CorrectionDialog month={open.month} today={today} initial={open.initial} onClose={close} />}
    </Ctx.Provider>
  )
}
