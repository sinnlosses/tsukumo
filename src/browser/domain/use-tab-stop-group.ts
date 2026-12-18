// 止まり場所の群の口ごとの tabIndex と、群の器に付ける手。
// 鍵は口の DOM の id で、群の中のフォーカスだけを状態に持ち、矢印の移り先へは id でフォーカスを移す。

import { useState, type FocusEvent, type KeyboardEvent } from "react"

import { tabbableIn } from "../utils/tab-order.ts"
import { neighborKeyOf, tabStopKeyOf } from "./tab-stop-group.ts"

type TabStopGroupAxis = "vertical" | "horizontal"

type TabStopGroupOptions = {
  /** 群の口の DOM の id を見た目の順に。 */
  readonly keys: readonly string[]
  readonly chosen?: string
  /** `vertical` は ↑↓、`horizontal` は ←→。 */
  readonly axis: TabStopGroupAxis
  /** 矢印でフォーカスを移したあとの副作用。 */
  readonly onMove?: (key: string) => void
  /** 開いている口（`chosen`）の Shift の無い Tab で、この DOM の id の器の最初の止まれる口へ移す。 */
  readonly chosenTabTarget?: string
}

export type TabStopGroup = {
  readonly tabIndexOf: (key: string) => 0 | -1
  /** 受けたキーは `preventDefault` する。呼ぶ側は `defaultPrevented` で受けたかを読む。 */
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  readonly onFocus: (event: FocusEvent<HTMLElement>) => void
  readonly onBlur: (event: FocusEvent<HTMLElement>) => void
}

const ARROW_DELTA = {
  vertical: new Map<string, 1 | -1>([
    ["ArrowUp", -1],
    ["ArrowDown", 1],
  ]),
  horizontal: new Map<string, 1 | -1>([
    ["ArrowLeft", -1],
    ["ArrowRight", 1],
  ]),
} satisfies Record<TabStopGroupAxis, ReadonlyMap<string, 1 | -1>>

export function useTabStopGroup(options: TabStopGroupOptions): TabStopGroup {
  const { keys, chosen, axis, onMove, chosenTabTarget } = options
  const [focused, setFocused] = useState<string>()
  const stop = tabStopKeyOf({
    keys,
    ...(chosen === undefined ? {} : { chosen }),
    ...(focused === undefined ? {} : { focused }),
  })

  return {
    tabIndexOf: (key) => (key === stop ? 0 : -1),
    onKeyDown: (event) => {
      if (
        event.nativeEvent.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return
      }
      const from = event.target instanceof Element ? event.target.id : ""
      const { ownerDocument } = event.currentTarget
      if (event.key === "Tab" && from === chosen && chosenTabTarget !== undefined) {
        const container = ownerDocument.getElementById(chosenTabTarget)
        const first = container === null ? undefined : tabbableIn(container)[0]
        if (first !== undefined) {
          event.preventDefault()
          first.focus()
        }
        return
      }
      const delta = ARROW_DELTA[axis].get(event.key)
      if (delta === undefined || !keys.includes(from)) {
        return
      }
      event.preventDefault()
      const next = neighborKeyOf(keys, from, delta)
      if (next === undefined) {
        return
      }
      ownerDocument.getElementById(next)?.focus()
      onMove?.(next)
    },
    onFocus: (event) => {
      if (event.target instanceof Element && keys.includes(event.target.id)) {
        setFocused(event.target.id)
      }
    },
    onBlur: (event) => {
      const next = event.relatedTarget
      if (!(next instanceof Node && event.currentTarget.contains(next))) {
        setFocused(undefined)
      }
    },
  }
}
