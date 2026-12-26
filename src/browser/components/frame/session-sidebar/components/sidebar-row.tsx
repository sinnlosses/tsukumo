// サイドバーのセッション1件の行。概況から行の値を選び、選んでいない件の吹き出しに答え待ちの問いと止まった理由を足す。

import { type ReactElement, useRef, useState } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { useSession } from "../../../../stores/session.ts"
import { type RowAsk, rowAskOf } from "../domain/row-ask.ts"
import { sessionRowViewOf } from "../domain/session-row-view.ts"
import type { SessionClose } from "../hooks/use-session-close.ts"
import type { SessionSelection } from "../hooks/use-session-selection.ts"
import { RowAllowOrDeny, RowFailure, RowQuestion } from "./row-ask-face.tsx"
import { SessionRow } from "./session-row/session-row.tsx"

const NO_ASK = { kind: "none" } as const satisfies RowAsk

/** 質問は「問いを見る」で開くまでセリフだけを出し、開いているあいだはセリフの代わりに問いを出す。セリフが無ければ初めから問いを出す。 */
export function SidebarRow(props: {
  readonly overview: SessionOverview
  readonly name: string
  readonly selected: boolean
  readonly now: number
  readonly onSelect: SessionSelection
  readonly close: SessionClose
}): ReactElement {
  const { overview, selected, onSelect, close } = props
  const { slot } = overview
  const [expandedSpeech, setExpandedSpeech] = useState("")
  const [openedAskId, setOpenedAskId] = useState("")
  const surfaceRef = useRef<HTMLButtonElement>(null)
  const connected = useSession((session) => session.connection === "open")
  const view = sessionRowViewOf(overview, { selected, now: props.now })
  // 選んだ件の問いは会話の画面のカードが持つ。
  const ask = selected ? NO_ASK : rowAskOf(overview)
  const foldable = ask.kind === "question" && view.speech !== undefined
  const opened = foldable && openedAskId === ask.id
  const speech = opened ? undefined : view.speech
  return (
    <SessionRow
      {...view}
      name={props.name}
      worktreeState=""
      speech={speech}
      speechExpanded={speech !== undefined && expandedSpeech === speech}
      onSpeechExpanded={(next, expanded) => {
        setExpandedSpeech(expanded ? next : "")
      }}
      bubbleContent={askContentOf(ask, {
        slot,
        onReturnFocus: () => {
          surfaceRef.current?.focus({ preventScroll: true })
        },
        fold: foldable
          ? {
              opened,
              onToggle: () => {
                setOpenedAskId(opened ? "" : ask.id)
              },
            }
          : undefined,
        onOpenCard: () => {
          onSelect({ slot, arrival: "inquiry" })
        },
      })}
      surfaceRef={surfaceRef}
      onOpen={() => {
        onSelect({ slot, arrival: "composer" })
      }}
      menu={[
        {
          kind: "section",
          key: "session",
          title: connected ? `セッション ${String(slot)}` : LINK_LOST_TITLE,
          items: [
            {
              key: "close",
              label: "閉じる",
              tone: "danger",
              disabled: !connected,
              onSelect: () => {
                close.request(overview)
              },
            },
          ],
        },
      ]}
      busy={close.closing.kind === "sending" && close.closing.slot === slot}
      notice={
        close.closing.kind === "refused" && close.closing.slot === slot
          ? close.closing.notice
          : undefined
      }
    />
  )
}

function askContentOf(
  ask: RowAsk,
  props: {
    readonly slot: SessionSlot
    readonly fold?: { readonly opened: boolean; readonly onToggle: () => void }
    readonly onOpenCard: () => void
    readonly onReturnFocus: () => void
  },
): ReactElement | undefined {
  switch (ask.kind) {
    case "none":
      return undefined
    case "failure":
      return <RowFailure reason={ask.reason} />
    case "allow-or-deny":
      return (
        <RowAllowOrDeny
          key={ask.id}
          slot={props.slot}
          ask={ask}
          onReturnFocus={props.onReturnFocus}
        />
      )
    case "question":
      return <RowQuestion key={ask.id} ask={ask} {...props} />
  }
}
