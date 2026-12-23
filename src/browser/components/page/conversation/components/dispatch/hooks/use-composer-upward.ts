// `<Composer>` の空の入力欄の ↑。帯の状態から移り先を決め、そこの押せる所へフォーカスを移す。

import { useInquiryJump } from "../../../../../../stores/inquiry-jump.ts"
import {
  NEXT_STEP_CARD_BUTTON_SELECTOR,
  NEXT_STEP_CARDS_ID,
} from "../../../stores/next-step-card-list.ts"
import { upwardTarget, type ComposerBandState } from "../domain/composer-band.ts"
import type { ComposerKey } from "../domain/composer-surface.ts"
import { useFavorJump } from "./use-favor-jump.ts"

type UseComposerUpwardArgs = {
  readonly draftText: string
  readonly bandState: ComposerBandState
}

/** 返す口は、↑ を移り先へ回して処理したら true。`composing` は IME の変換中か。 */
export function useComposerUpward(
  args: UseComposerUpwardArgs,
): (event: ComposerKey, composing: boolean) => boolean {
  const requestInquiryJump = useInquiryJump((state) => state.requestJump)
  const jumpToFavor = useFavorJump()

  return (event, composing) => {
    if (!isPlainArrowUp(event, composing) || args.draftText !== "") {
      return false
    }
    const target = upwardTarget(args.bandState)
    if (target === "none") {
      return false
    }
    event.preventDefault()
    if (target === "inquiry") {
      requestInquiryJump({ focus: true })
    } else if (target === "next-steps") {
      focusNextStepCards()
    } else {
      jumpToFavor()
    }
    return true
  }
}

function isPlainArrowUp(event: ComposerKey, composing: boolean): boolean {
  return (
    event.key === "ArrowUp" && !composing && !event.metaKey && !event.ctrlKey && !event.shiftKey
  )
}

/**
 * 流れの末尾の区画「次の一手」を見える範囲へ寄せ、先頭のカードのボタンへフォーカスを移す。
 * 区画が描かれていなければ何もしない。既に見えていればスクロールしない。
 */
function focusNextStepCards(): void {
  const section = document.getElementById(NEXT_STEP_CARDS_ID)
  if (section === null) {
    return
  }
  section.scrollIntoView({ block: "nearest" })
  section.querySelector<HTMLElement>(NEXT_STEP_CARD_BUTTON_SELECTOR)?.focus({ preventScroll: true })
}
