// 入力欄の側から、流れの末尾の区画「次の一手」を見える範囲へ寄せ、先頭のカードのボタンへフォーカスを移す口。

import {
  NEXT_STEP_CARD_BUTTON_SELECTOR,
  NEXT_STEP_CARDS_ID,
} from "../../../stores/next-step-card-list.ts"

/** 区画が描かれていなければ何もしない。既に見えていればスクロールしない。 */
export function focusNextStepCards(): void {
  const section = document.getElementById(NEXT_STEP_CARDS_ID)
  if (section === null) {
    return
  }
  section.scrollIntoView({ block: "nearest" })
  section.querySelector<HTMLElement>(NEXT_STEP_CARD_BUTTON_SELECTOR)?.focus({ preventScroll: true })
}
