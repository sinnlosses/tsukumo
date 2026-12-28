// 印刷の直前に、畳んだ行を描き、紙の中のまだ描いていない図を描き始め、遅延読み込みの画像を読ませる。畳んだ行は印刷のあと戻す。
// 印刷は図を描き終えるまで待たないので、描き始めた図はその回の紙では注の1行のまま（印刷し直すと載る）。画像は同じ回の紙に載る。
// beforeprint が起きない環境（WebKit の emulateMedia など）では何もせず、畳んだ行と注の1行と載らない画像のまま。

import type { RefObject } from "react"

import { printMark, printMarkSelector } from "../../../../../../features/report/print-mark.ts"
import { markOneLineTables } from "../../../../../../features/report/print-table-fit.ts"
import { setReportPrinting } from "../../../../../../features/report/report-print-static.ts"
import { revealUnseen } from "../../../../../../features/report/seen-reveal.ts"
import { useEventListener } from "../../../../../../hooks/use-event-listener.ts"

/** @param rootRef メインビューの根（中の紙を全部準備する） */
export function usePaperBeforePrint(rootRef: RefObject<HTMLElement | null>): void {
  useEventListener(window, "afterprint", () => {
    setReportPrinting(false)
  })
  useEventListener(window, "beforeprint", () => {
    // 下で紙の中を引く前に描き替え、新しく描いた行の図と画像も拾う。
    setReportPrinting(true)
    const papers = rootRef.current?.querySelectorAll(printMarkSelector(printMark.paper)) ?? []
    for (const paper of papers) {
      preparePaper(paper)
    }
  })
}

function preparePaper(paper: Element): void {
  markOneLineTables(paper)
  revealUnseen(paper)
  for (const image of paper.querySelectorAll("img")) {
    if (image.loading === "lazy") {
      image.loading = "eager"
    }
  }
}
