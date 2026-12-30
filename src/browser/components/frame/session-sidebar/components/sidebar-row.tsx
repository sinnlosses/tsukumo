// サイドバーのセッション1件の行。概況から行の値を選び、選んでいない件の吹き出しに答え待ちの問いと止まった理由を足す。

import { type ReactElement, useRef, useState } from "react"

import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { useClockText } from "../../../../stores/clock.ts"
import { useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSession } from "../../../../stores/session.ts"
import { type RowAsk, rowAskOf } from "../domain/row-ask.ts"
import { rowStandingOf } from "../domain/row-standing.ts"
import { rowTimeText } from "../domain/row-time.ts"
import { sessionRowViewOf } from "../domain/session-row-view.ts"
import type { SidebarSessionRow } from "../domain/sidebar-group.ts"
import { useHeldSpeech } from "../hooks/use-held-speech.ts"
import type { SessionClose } from "../hooks/use-session-close.ts"
import type { SessionSelection } from "../hooks/use-session-selection.ts"
import { NestedLaneList } from "./nested-lane-list.tsx"
import { RowAllowOrDeny, RowFailure, RowQuestion } from "./row-ask-face.tsx"
import { SessionRow } from "./session-row/session-row.tsx"
import { worktreeMenuOf } from "./worktree-menu.ts"

const NO_ASK = { kind: "none" } as const satisfies RowAsk

/** 質問は「質問を見る」で開くまでセリフだけを出し、開いているあいだはセリフの代わりに問いを出す。セリフが無ければ初めから問いを出す。 */
export function SidebarRow(props: {
  readonly row: SidebarSessionRow
  readonly name: string
  /** 作業ツリーの様子の字。空なら出さない。 */
  readonly worktreeState: string
  readonly selected: boolean
  /** 一覧を操作しているあいだは、セリフを差し替えない。 */
  readonly speechHeld: boolean
  readonly onSelect: SessionSelection
  readonly close: SessionClose
  /** 作業ツリーのパスを受けて、消すダイアログを開く。 */
  readonly onRemoveWorktree: (path: string) => void
}): ReactElement {
  const { selected, onSelect, close } = props
  const { overview, worktree } = props.row
  const { slot } = overview
  const [expandedSpeech, setExpandedSpeech] = useState("")
  const [openedAskId, setOpenedAskId] = useState("")
  const surfaceRef = useRef<HTMLButtonElement>(null)
  const connected = useSession((session) => session.connection === "open")
  const heldSpeech = useHeldSpeech(
    { status: overview.status, speech: overview.latestSpeech },
    props.speechHeld,
  )
  const standing = useSessionOverview((state) => rowStandingOf(overview, state.seenCompletions))
  const { time, ...view } = sessionRowViewOf(overview, { standing, selected, speech: heldSpeech })
  const timeText = useClockText(time.kind !== "none", (now) => rowTimeText(time, now))
  // 選んだ件の問いは会話の画面のカードが持つ。
  const ask = selected ? NO_ASK : rowAskOf(overview)
  const foldable = ask.kind === "question" && view.speech !== undefined
  const opened = foldable && openedAskId === ask.id
  const speech = opened ? undefined : view.speech
  const open = (): void => {
    onSelect({ slot, arrival: "composer" })
  }
  return (
    <>
      <SessionRow
        {...view}
        time={timeText}
        name={props.name}
        worktreeState={props.worktreeState}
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
        reason={
          ask.kind === "failure" ? (
            <RowFailure reason={ask.reason} name={props.name} onOpen={open} />
          ) : undefined
        }
        surfaceRef={surfaceRef}
        onOpen={open}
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
          ...(worktree === undefined
            ? []
            : worktreeMenuOf(worktree, {
                row: "session",
                disabled: !connected,
                onRemove: props.onRemoveWorktree,
              })),
        ]}
        busy={close.closing.kind === "sending" && close.closing.slot === slot}
        notice={
          close.closing.kind === "refused" && close.closing.slot === slot
            ? close.closing.notice
            : undefined
        }
      />
      <NestedLaneList
        name={props.name}
        lanes={overview.lanes}
        status={overview.status}
        character={overview.character}
        speechFolded={selected}
        speechHeld={props.speechHeld}
      />
    </>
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
    case "failure":
      return undefined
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
