// 「手順」の一覧を開いたとき、フォーカスを面の根へ移すフック。
// 失敗した手順を指して開いたときは、最初の失敗の行までスクロールしてその行へ移す。

import { useRef, type RefObject } from "react"

import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import type { StepsLanding } from "../../../stores/work-strip-step-list.ts"

/** 失敗の行の開閉の見出し（`CurrentWorkStepGroup` の行の包みに付く `data-step-failed` の中のボタン）。 */
const FAILED_STEP_TRIGGER = "[data-step-failed] button[aria-expanded]"

/** 一覧の根に付ける ref。`landing` が `top` のとき、または失敗の行が無いときは、根へフォーカスを移す。 */
export function useStepsLanding(landing: StepsLanding): RefObject<HTMLDivElement | null> {
  const listRef = useRef<HTMLDivElement>(null)

  useExternalSync(() => {
    const list = listRef.current
    if (list === null) {
      return
    }
    const trigger =
      landing.kind === "top"
        ? undefined
        : (list.querySelector<HTMLElement>(FAILED_STEP_TRIGGER) ?? undefined)
    if (trigger === undefined) {
      list.focus({ preventScroll: true })
      return
    }
    trigger.scrollIntoView({ block: "nearest" })
    trigger.focus({ preventScroll: true })
  }, [landing])

  return listRef
}
