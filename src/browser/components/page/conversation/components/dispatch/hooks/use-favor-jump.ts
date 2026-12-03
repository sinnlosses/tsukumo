// 入力欄の側から、紙の中のお願いの欄を見える範囲へ送り、その最初の押せる所（無ければ欄そのもの）へフォーカスを移す口。

import { useFavorVisibility } from "../../../stores/favor-visibility.ts"

/** お願いの欄が無いときは何もしない口を返す。 */
export function useFavorJump(): () => void {
  const favorId = useFavorVisibility((state) => state.favorId)
  return () => {
    if (favorId === undefined) {
      return
    }
    const favor = document.getElementById(favorId)
    if (favor === null) {
      return
    }
    favor.scrollIntoView({ block: "start" })
    favorFocusTarget(favor).focus({ preventScroll: true })
  }
}

/** 押した「お願いへ」は欄が見えると外れるので、押せる所が無ければ欄そのものを移る先にする。 */
function favorFocusTarget(favor: HTMLElement): HTMLElement {
  const action = favor.querySelector<HTMLElement>(FAVOR_FIRST_ACTION_SELECTOR)
  if (action !== null) {
    return action
  }
  favor.tabIndex = -1
  return favor
}

/** お願いの欄の中で最初にフォーカスを受ける口。 */
const FAVOR_FIRST_ACTION_SELECTOR = "button, a[href], input, textarea, select"
