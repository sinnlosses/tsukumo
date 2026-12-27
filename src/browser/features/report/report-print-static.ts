// 印刷のあいだだけ、畳んだ行まで全部を描かせる切り替え。
// 描いていない行は CSS では紙に出せない。書き出しの切り替えは開閉のチェックボックスを描くので、紙には使わない。

import { useSyncExternalStore } from "react"
import { flushSync } from "react-dom"

const ATTRIBUTE = "data-report-printing"
const CHANGE_EVENT = "tsukumo:report-printing"

/** 紙に出す形を描くあいだか。 */
export function useReportPrinting(): boolean {
  return useSyncExternalStore(subscribe, readPrinting, () => false)
}

/**
 * 紙に出す形への切り替え。描き替えは戻るまでに同期で済む。
 * React の描画と effect の中からは呼べない（`flushSync` が効かない）。
 */
export function setReportPrinting(on: boolean): void {
  flushSync(() => {
    document.documentElement.toggleAttribute(ATTRIBUTE, on)
    window.dispatchEvent(new Event(CHANGE_EVENT))
  })
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

function readPrinting(): boolean {
  return document.documentElement.hasAttribute(ATTRIBUTE)
}
