// 指されたタスクのスライドに付ける札。枠は CSS が札の有無で引き、付いた時点でスライドの頭へ送る。

import type { ReactElement } from "react"

import { Badge } from "../../../components/ui/badge/badge.tsx"
import { scrollWithinDocument } from "../../../utils/scroller.ts"
import notationStyles from "../renderer/report-notation.module.css"

export function OpenedTaskMark(): ReactElement {
  return (
    <span className={notationStyles["report-slide-opened"]} ref={revealSlide}>
      {/* 枠の線の上に載るので、地が透けない塗りにする。 */}
      <Badge tone="accent" className={notationStyles["report-slide-opened-badge"] ?? ""}>
        開いたタスク
      </Badge>
    </span>
  )
}

/** 描くたびに呼び直されないよう、部品の外に置く。 */
function revealSlide(mark: HTMLSpanElement | null): void {
  const slide = mark?.parentElement
  if (slide === null || slide === undefined) {
    return
  }
  scrollWithinDocument(slide, { block: "start", behavior: "auto", upTo: "first-scroller" })
}
