// 紙の無い画面の印刷で出す案内の1行。画面では隠し、印刷でだけ出す。

import type { ReactElement } from "react"

import { printMark } from "../../../../../features/report/print-mark.ts"
import { useReadingTurn } from "../../stores/reading-turn.ts"

const NO_REPORT_TEXT =
  "印刷できる最終レポートがない。最終レポートのあるやり取りを選んでから印刷する"

const FOLDED_TEXT = "読んでいるやり取りは畳んであるため印刷できない。全文を開いてから印刷する"

export function PrintAbsentLine(): ReactElement {
  const { folded } = useReadingTurn()
  return (
    <p hidden {...printMark.absent}>
      {folded ? FOLDED_TEXT : NO_REPORT_TEXT}
    </p>
  )
}
