// 狭い画面の右の丸ボタン（■ か ↑）のロジック。押す先は `useTurnStatus` の `action` と同じで、■ だけ確かめの札を挟む。

import { useState } from "react"

import { LINK_LOST_TITLE } from "../../../domain/link-lost-title.ts"
import { sendableText } from "../../../domain/sendable-text.ts"
import { useComposerDraft } from "../../../stores/composer-draft.ts"
import { useTurnStatus } from "./use-turn-status.ts"

const ASK_LABEL = "中断する"

export type PhoneTurnActionModel =
  | {
      readonly kind: "interrupt"
      readonly label: string
      /** サーバと切れている間は ■ と札の「止める」を押せない。札は開いたまま残す。 */
      readonly disabled: boolean
      readonly title: string
      readonly confirming: boolean
      readonly onAsk: () => void
      readonly onStop: () => void
      readonly onKeep: () => void
    }
  | {
      readonly kind: "send"
      readonly label: string
      readonly title: string
      readonly emphasis: "solid" | "quiet"
      readonly disabled: boolean
    }

export function usePhoneTurnAction(): PhoneTurnActionModel {
  const { action } = useTurnStatus()
  const drafted = useComposerDraft((state) => sendableText(state.draft.text) !== undefined)
  const [confirming, setConfirming] = useState(false)

  if (action.kind === "interrupt") {
    return {
      kind: "interrupt",
      label: ASK_LABEL,
      disabled: action.disabled,
      title: action.disabled ? LINK_LOST_TITLE : ASK_LABEL,
      confirming,
      onAsk: () => {
        setConfirming(true)
      },
      onStop: () => {
        if (action.disabled) {
          return
        }
        setConfirming(false)
        action.onInterrupt()
      },
      onKeep: () => {
        setConfirming(false)
      },
    }
  }
  return {
    kind: "send",
    label: action.label,
    title: action.title,
    emphasis: action.emphasis,
    disabled: action.disabled || !drafted,
  }
}
