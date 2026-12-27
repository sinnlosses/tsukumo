// HTML の書き出しの写しを作るあいだだけ、畳んだ中身まで全部を描かせる切り替え。
// 写しは画面の DOM の複製なので、描いていない行は写らない。

import { reportRootSwitchOf } from "./report-root-switch.ts"

const exportStatic = reportRootSwitchOf("data-report-export-static", "tsukumo:report-export-static")

/** 書き出し用の形を描くあいだか。 */
export const useReportExportStatic = exportStatic.useOn

/** 画面を書き出し用の形に描き替えてから `build` を呼び、戻す。 */
export function withReportExportStatic<T>(build: () => T): T {
  exportStatic.set(true)
  try {
    return build()
  } finally {
    exportStatic.set(false)
  }
}
