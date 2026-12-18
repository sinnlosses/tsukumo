// 印刷の直前に、紙の中のまだ描いていない図を描き始め、遅延読み込みの画像を読ませる。
// 印刷は図を描き終えるまで待たないので、描き始めた図はその回の紙では注の1行のまま（印刷し直すと載る）。画像は同じ回の紙に載る。
// beforeprint が起きない環境（WebKit の emulateMedia など）では何もせず、注の1行と載らない画像のまま。

import type { RefObject } from "react"

import { printMark, printMarkSelector } from "../../../../../../features/report/print-mark.ts"
import { revealUnseen } from "../../../../../../features/report/seen-reveal.ts"
import { useEventListener } from "../../../../../../hooks/use-event-listener.ts"

/** @param rootRef メインビューの根（紙はこの中に高々1つ） */
export function usePaperBeforePrint(rootRef: RefObject<HTMLElement | null>): void {
  useEventListener(window, "beforeprint", () => {
    const paper = rootRef.current?.querySelector(printMarkSelector(printMark.paper))
    if (paper === null || paper === undefined) {
      return
    }
    revealUnseen(paper)
    for (const image of paper.querySelectorAll("img")) {
      if (image.loading === "lazy") {
        image.loading = "eager"
      }
    }
  })
}
