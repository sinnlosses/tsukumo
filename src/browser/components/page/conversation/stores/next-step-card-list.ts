// 区画「次の一手」が出ているかと、依頼を送って消した区画。
// 区画は流れの側が描き、入力欄の側（↑ の移る先・送ったときの消去）が読む（配置先が離れているので store を挟む）。
// 鍵は区画の元の最終レポートの鍵で、区画が無いあいだは shownKey が undefined。

import { create } from "zustand"

import { onSessionSwitch } from "../../../../stores/session-overview.ts"

type NextStepCardsState = {
  readonly shownKey?: string
  /** 依頼を送って消した区画の鍵。 */
  readonly dismissedKey?: string
  readonly attach: (key: string) => void
  /** 今の区画が `key` のときだけ外す（次の区画が先に付いていれば、それを残す）。 */
  readonly detach: (key: string) => void
  readonly dismiss: () => void
}

export const useNextStepCards = create<NextStepCardsState>()((set) => ({
  attach: (key) => {
    set({ shownKey: key })
  },
  detach: (key) => {
    set((state) => (state.shownKey === key ? { shownKey: undefined } : {}))
  },
  dismiss: () => {
    set((state) => ({ dismissedKey: state.shownKey }))
  },
}))

// 出ている区画の鍵は、区画の部品が付け外しする。
onSessionSwitch(() => {
  useNextStepCards.setState({ dismissedKey: undefined })
})

export function nextStepCardsShown(
  state: Pick<NextStepCardsState, "shownKey" | "dismissedKey">,
): boolean {
  return state.shownKey !== undefined && state.dismissedKey !== state.shownKey
}

/** 区画の元の最終レポートの鍵。やり取りの番号とステップの `id` から組む。 */
export function nextStepReportKey(turnId: number, stepId: number): string {
  return `${String(turnId)}:${String(stepId)}`
}

/** 区画の section の id。区画は最新のやり取りにだけ出るので、ページに1つ。 */
export const NEXT_STEP_CARDS_ID = "next-step-cards"

/** 区画の中のカードのボタン（区画の頭の「ほか n 件」を除く）。 */
export const NEXT_STEP_CARD_BUTTON_SELECTOR = "li button"
