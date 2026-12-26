// セッションを閉じる口。作業中か答え待ちなら確認を挟み、断られた・届かなかったことを行に知らせる。
// 閉じた件の行は概況から消え、描いていた件なら接続が並びの先頭の件へ替える。

import { useState } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import { useComposerFocus } from "../../../../stores/composer-focus.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { useSession } from "../../../../stores/session.ts"
import { closeAlertOf } from "../domain/session-close.ts"

type Closing =
  | { readonly kind: "idle" }
  | { readonly kind: "confirming" | "sending"; readonly slot: SessionSlot }
  | { readonly kind: "refused"; readonly slot: SessionSlot; readonly notice: string }

export type SessionClose = {
  readonly closing: Closing
  readonly request: (overview: SessionOverview) => void
  readonly send: (slot: SessionSlot) => void
  readonly cancel: () => void
}

export function useSessionClose(): SessionClose {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const [closing, setClosing] = useState<Closing>({ kind: "idle" })

  const send = async (slot: SessionSlot): Promise<void> => {
    setClosing({ kind: "sending", slot })
    const result = await dispatchAwaited((client) => client.sessionRegistry.close({ slot }))
    if (result.kind !== "ok") {
      setClosing({
        kind: "refused",
        slot,
        notice: result.kind === "invalid" ? result.reason : "サーバに届かなかった",
      })
      return
    }
    setClosing({ kind: "idle" })
    // 押した ⋯ は行ごと消えるので、フォーカスを入力欄へ移す。引き出しはフォーカスを中に留める。
    if (useSessionSidebar.getState().placement.kind === "beside") {
      useComposerFocus.getState().requestFocus()
    }
  }

  return {
    closing,
    request: ({ slot, status }) => {
      if (closeAlertOf(status) === "") {
        void send(slot)
      } else {
        setClosing({ kind: "confirming", slot })
      }
    },
    send: (slot) => {
      void send(slot)
    },
    cancel: () => {
      setClosing({ kind: "idle" })
    },
  }
}
