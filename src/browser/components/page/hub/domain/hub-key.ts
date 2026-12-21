// ハブのページで打たれたキー（⌃⌥ と数字・⌃⌥A・⌥ の2度押し・格子のあいだの修飾キーなしの 1〜9）の読み取り。
// 部屋の中で打ったキーは部屋が知らせで渡すので、ここではハブの document に届いたものだけを読む。

import {
  gridKeyMessage,
  type GridKeyEvent,
  type OptionTapState,
  readOptionDoubleTap,
} from "../../../../lib/grid-key.ts"
import type { HubViewKind } from "./hub-view.ts"

export type HubKeyInput =
  | { readonly kind: "digit"; readonly digit: number }
  | { readonly kind: "jump-awaiting" }
  | { readonly kind: "page-toggle" }

/** `input` が `none` のキーは既定の動きを止めない。 */
export function readHubKey(
  tap: OptionTapState,
  event: GridKeyEvent & { readonly repeat: boolean },
  now: number,
  view: HubViewKind | "no-room",
): { readonly tap: OptionTapState; readonly input: HubKeyInput | "none" } {
  const option = readOptionDoubleTap(tap, event, now)
  if (option.doubleTap) {
    return { tap: option.state, input: { kind: "page-toggle" } }
  }
  const message = gridKeyMessage(event)
  if (message !== "none") {
    return {
      tap: option.state,
      input:
        "digit" in message ? { kind: "digit", digit: message.digit } : { kind: "jump-awaiting" },
    }
  }
  const digit = view === "grid" ? plainDigit(event) : "none"
  return { tap: option.state, input: digit === "none" ? "none" : { kind: "digit", digit } }
}

/** 修飾キーなしの 1〜9。 */
function plainDigit(event: GridKeyEvent): number | "none" {
  if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
    return "none"
  }
  const match = /^(?:Digit|Numpad)([1-9])$/u.exec(event.code)
  return match === null ? "none" : Number(match[1])
}
