// HTML の書き出しの写しを作るあいだだけ、畳んだ中身まで全部を描かせる切り替え。
// 写しは画面の DOM の複製なので、描いていない行は写らない。

import { useSyncExternalStore } from "react"
import { flushSync } from "react-dom"

const ATTRIBUTE = "data-report-export-static"
const CHANGE_EVENT = "tsukumo:report-export-static"

/** 書き出し用の形を描くあいだか。 */
export function useReportExportStatic(): boolean {
  return useSyncExternalStore(subscribe, readStatic, () => false)
}

/**
 * 画面を書き出し用の形に描き替えてから `build` を呼び、戻す。描き替えは呼んでいるあいだに同期で済む。
 * React の描画と effect の中からは呼べない（`flushSync` が効かない）。
 */
export function withReportExportStatic<T>(build: () => T): T {
  switchStatic(true)
  try {
    return build()
  } finally {
    switchStatic(false)
  }
}

function switchStatic(on: boolean): void {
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

function readStatic(): boolean {
  return document.documentElement.hasAttribute(ATTRIBUTE)
}
