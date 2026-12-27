// 印刷のあいだだけ、畳んだ行まで全部を描かせる切り替え。
// 描いていない行は CSS では紙に出せない。書き出しの切り替えは開閉のチェックボックスを描くので、紙には使わない。

import { reportRootSwitchOf } from "./report-root-switch.ts"

const printing = reportRootSwitchOf("data-report-printing", "tsukumo:report-printing")

/** 紙に出す形を描くあいだか。 */
export const useReportPrinting = printing.useOn

/** 紙に出す形への切り替え。 */
export const setReportPrinting = printing.set
