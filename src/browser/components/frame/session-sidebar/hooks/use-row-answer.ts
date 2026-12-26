// 行の中の答えを、描いている件を替えずにそのセッションへ送る口。
// 送れたあとは、答えた答え待ちが概況から消えて行が描き替わるまで押せないままにする。

import { useState } from "react"

import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { useSession } from "../../../../stores/session.ts"

/** `chosen` の `labels` は、問いの順に選んだ選択肢を1つずつ。 */
type RowAnswerChoice =
  | { readonly kind: "allow" }
  | { readonly kind: "deny" }
  | { readonly kind: "chosen"; readonly labels: readonly string[] }

export type RowAnswer = {
  readonly send: (choice: RowAnswerChoice) => void
  /** 切れているあいだと、送ってから行が描き替わるまで。 */
  readonly disabled: boolean
  /** 切れていて押せない理由。 */
  readonly title?: string
  /** 断られた・届かなかった送りの知らせ。無ければ空。 */
  readonly notice: string
}

type Sending =
  | { readonly kind: "idle" | "sent" }
  | { readonly kind: "refused"; readonly notice: string }

/** `onAnswered` は、送った答えが受け付けられたときに呼ぶ。 */
export function useRowAnswer(slot: SessionSlot, id: string, onAnswered: () => void): RowAnswer {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const connected = useSession((session) => session.connection === "open")
  const [sending, setSending] = useState<Sending>({ kind: "idle" })

  const send = async (choice: RowAnswerChoice): Promise<void> => {
    setSending({ kind: "sent" })
    const answer =
      choice.kind === "chosen"
        ? {
            kind: "answers" as const,
            answers: choice.labels.map((label) => ({ kind: "chosen" as const, labels: [label] })),
          }
        : choice
    const result = await dispatchAwaited((client) =>
      client.session.answer({ id, answer }, { context: { slot } }),
    )
    if (result.kind === "ok") {
      onAnswered()
      return
    }
    setSending({
      kind: "refused",
      notice: result.kind === "invalid" ? result.reason : "サーバに届かなかった",
    })
  }

  return {
    send: (choice) => {
      void send(choice)
    },
    disabled: !connected || sending.kind === "sent",
    title: connected ? undefined : LINK_LOST_TITLE,
    notice: sending.kind === "refused" ? sending.notice : "",
  }
}
