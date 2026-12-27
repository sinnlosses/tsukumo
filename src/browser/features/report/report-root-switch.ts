// 文書全体の描き方の切り替え。`html` の属性に持ち、変わったことは独自イベントで購読側へ知らせる。

import { useSyncExternalStore } from "react"
import { flushSync } from "react-dom"

type ReportRootSwitch = {
  readonly useOn: () => boolean
  /**
   * 切り替える。描き替えは戻るまでに同期で済む。
   * React の描画と effect の中からは呼べない（`flushSync` が効かない）。
   */
  readonly set: (on: boolean) => void
}

export function reportRootSwitchOf(attribute: string, changeEvent: string): ReportRootSwitch {
  const subscribe = (onChange: () => void): (() => void) => {
    window.addEventListener(changeEvent, onChange)
    return () => {
      window.removeEventListener(changeEvent, onChange)
    }
  }
  const read = (): boolean => document.documentElement.hasAttribute(attribute)

  return {
    useOn: () => useSyncExternalStore(subscribe, read, () => false),
    set: (on) => {
      flushSync(() => {
        document.documentElement.toggleAttribute(attribute, on)
        window.dispatchEvent(new Event(changeEvent))
      })
    },
  }
}
