// 答え待ちの許可要求と質問を、入力欄のすぐ上に固定して出す札。狭い画面（760px 以下）だけに出す。

import { useRef, useState, type ReactElement } from "react"

import { useExternalSync } from "../../../../../hooks/use-external-sync.ts"
import { usePhoneWidth } from "../../../../../hooks/use-phone-width.ts"
import { useInquiryAnswer } from "../../stores/inquiry-answer.ts"
import { pendingAskChips } from "./domain/pending-ask-chip-list.ts"
import {
  PresentationalPendingAskCard,
  type PendingAskSheet,
} from "./presentational-pending-ask-card.tsx"

const CLOSED_SHEET = { kind: "closed" } satisfies PendingAskSheet

export function PendingAskCard(): ReactElement | undefined {
  const inquiry = useInquiryAnswer()
  const phone = usePhoneWidth()
  const [sheet, setSheet] = useState<PendingAskSheet>(CLOSED_SHEET)
  const cardRef = useRef<HTMLElement>(null)
  const inquiryId = inquiry.kind === "none" ? undefined : inquiry.id

  // 背の低い窓では `#app` が転がり、送りの位置しだいでカードが画面の外に出る。転がる祖先が無ければ何も動かない。
  useExternalSync(() => {
    if (inquiryId !== undefined && phone) {
      cardRef.current?.scrollIntoView({ block: "nearest" })
    }
  }, [inquiryId, phone])

  if (inquiry.kind === "none" || !phone) {
    return undefined
  }
  const shown = sheet.kind !== "closed" && sheet.askId === inquiry.id ? sheet : CLOSED_SHEET
  return (
    <PresentationalPendingAskCard
      cardRef={cardRef}
      inquiry={inquiry}
      chips={pendingAskChips(inquiry)}
      sheet={shown}
      onOpenSheet={(kind) => {
        setSheet({ kind, askId: inquiry.id })
      }}
      onCloseSheet={() => {
        setSheet(CLOSED_SHEET)
      }}
    />
  )
}
