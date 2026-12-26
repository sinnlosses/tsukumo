// 狭い画面の右の丸ボタン（■ か ↑）のロジック。中断は `useTurnStatus` の `seat`（仕事）か `action`（雑談）と同じ先で、■ だけ確かめの札を挟む。
// 仕事のターンを止められるあいだは、送れる字があれば ■ でなく ↑ にする。雑談は字があっても ■。

import { useState } from "react"

import { LINK_LOST_TITLE } from "../../../../../../domain/link-lost-title.ts"
import { sendableText } from "../../../domain/sendable-text.ts"
import { useComposerDraft } from "../../../stores/composer-draft.ts"
import { useSeatHold, useTurnStatus } from "./use-turn-status.ts"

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
  const { seat, action } = useTurnStatus()
  const drafted = useComposerDraft((state) => sendableText(state.draft.text) !== undefined)
  const [confirming, setConfirming] = useState(false)
  const workStop = seat.kind === "interrupt" && !drafted ? seat : undefined
  const hold = useSeatHold(workStop !== undefined)

  // 札は ■ と一緒に閉じる。描画中に閉じ、次に ■ が出たときに開き直らないようにする。
  if (confirming && workStop === undefined && action.kind !== "interrupt") {
    setConfirming(false)
  }

  const askToStop = (
    stop: {
      readonly disabled: boolean
      readonly onInterrupt: () => void
    },
    holdingPress: boolean,
  ): PhoneTurnActionModel => ({
    kind: "interrupt",
    label: ASK_LABEL,
    disabled: stop.disabled,
    title: stop.disabled ? LINK_LOST_TITLE : ASK_LABEL,
    confirming,
    onAsk: () => {
      if (holdingPress) {
        return
      }
      setConfirming(true)
    },
    onStop: () => {
      if (stop.disabled) {
        return
      }
      setConfirming(false)
      stop.onInterrupt()
    },
    onKeep: () => {
      setConfirming(false)
    },
  })

  if (workStop !== undefined) {
    return askToStop(workStop, hold.holding)
  }
  if (action.kind === "interrupt") {
    return askToStop(action, false)
  }
  return {
    kind: "send",
    label: action.label,
    title: action.title,
    emphasis: action.emphasis,
    disabled: action.disabled || !drafted,
  }
}
