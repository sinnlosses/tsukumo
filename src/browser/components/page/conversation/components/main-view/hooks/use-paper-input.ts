// メインビューを転がす操作（ホイール・キー・タッチ・スクロールバー）の購読。

import type { RefObject } from "react"

import { useMountEffect } from "../../../../../../hooks/use-mount-effect.ts"
import { scrollerOf } from "../../../../../../utils/scroller.ts"
import { isUpwardKey } from "../domain/upward-key.ts"

/** @param onInput 操作が届くたびに、上へ送る操作かどうかを渡す。マウントした時点の関数を呼び続ける */
export function usePaperInput(
  rootRef: RefObject<HTMLElement | null>,
  onInput: (upward: boolean) => void,
): void {
  useMountEffect(() => {
    const root = rootRef.current
    if (root === null) {
      return undefined
    }
    const scroller = scrollerOf(root)
    const listening = new AbortController()
    const passive = { capture: true, passive: true, signal: listening.signal }
    const isInside = (event: Event): boolean =>
      event.target instanceof Node && scroller.contains(event.target)
    document.addEventListener(
      "wheel",
      (event) => {
        if (isInside(event)) {
          onInput(event.deltaY < 0)
        }
      },
      passive,
    )
    document.addEventListener(
      "keydown",
      ({ key, isComposing, shiftKey, target }) => {
        onInput(isUpwardKey({ key, isComposing, shiftKey, ...(target === null ? {} : { target }) }))
      },
      passive,
    )
    // スクロールバーを押したときは、転がる要素そのものに届く。
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (isInside(event)) {
          onInput(event.target === scroller)
        }
      },
      passive,
    )
    const touch: { y?: number } = {}
    const onTouch = (event: TouchEvent): void => {
      const y = event.touches[0]?.clientY
      if (y !== undefined && isInside(event)) {
        onInput(touch.y !== undefined && y > touch.y)
        touch.y = y
      }
    }
    document.addEventListener(
      "touchstart",
      (event) => {
        delete touch.y
        onTouch(event)
      },
      passive,
    )
    document.addEventListener("touchmove", onTouch, passive)
    return () => {
      listening.abort()
    }
  })
}
