// 開いている面（ポップオーバー・落ちてくる面）を閉じる合図を、開いている間だけ `document` から取るフック。
// 合図はどの `root` にも入らない `pointerdown` と Esc で、`focusOutside` を渡した呼び手にはどの `root` にも入らない要素へのフォーカスの移動も足す。
// 閉じている間はハンドラを1つも載せない。
//
// 何を閉じるか・閉じたあとどこへフォーカスを戻すかは持たない（呼び出し側が `onDismiss` で決める）。
// 合図の種類を引数で渡すのは、Esc のときだけフォーカスを押した口へ戻す呼び出し側があるため。
//
// 購読は `open` が変わるときだけ載せ直す（`onDismiss` は最新を読む）。

import type { RefObject } from "react"

import { acquireOverlay } from "../lib/open-overlay.ts"
import { useEventListener } from "./use-event-listener.ts"
import { useExternalSync } from "./use-external-sync.ts"

/** 閉じる合図の出どころ。Esc とそれ以外を呼び出し側が区別できるようにする。 */
export type DismissCause = "outside" | "escape"

type DismissSignalOptions = {
  readonly open: boolean
  /** 「外側」の基準になる要素。どれかの中での `pointerdown` とフォーカスの移動では閉じない。どれもまだ無いうちは閉じない。 */
  readonly rootRefs: readonly RefObject<HTMLElement | null>[]
  /** 真のとき、どの `root` にも入らない要素がフォーカスを受けたら `"outside"` で閉じる合図を出す。 */
  readonly focusOutside?: boolean
  readonly onDismiss: (cause: DismissCause) => void
}

export function useDismissSignal(options: DismissSignalOptions): void {
  const { open, rootRefs, focusOutside, onDismiss } = options

  useExternalSync(() => {
    if (!open) {
      return
    }
    return acquireOverlay()
  }, [open])

  function dismissIfOutside(event: Event): void {
    const target = event.target
    const roots = rootRefs.flatMap((ref) => (ref.current === null ? [] : [ref.current]))
    if (
      roots.length > 0 &&
      target instanceof Node &&
      !roots.some((root) => root.contains(target))
    ) {
      onDismiss("outside")
    }
  }

  useEventListener(document, "pointerdown", dismissIfOutside, { enabled: open })

  useEventListener(document, "focusin", dismissIfOutside, {
    enabled: open && focusOutside === true,
  })

  useEventListener(
    document,
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        onDismiss("escape")
      }
    },
    { enabled: open },
  )
}
