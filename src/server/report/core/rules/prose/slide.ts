// スライドで組んだ本文の、見出しと本文の長さの条。根の子の `Slide` だけを読み、数だけを持って本文の字は持たない。

import type { A2uiReportComponent } from "../../../../../shared/report/a2ui-report-catalog.ts"
import { A2UI_ROOT_ID, a2uiPartsById } from "../../../../../shared/report/a2ui-report-outline.ts"
import { MAX_SLIDE_HEADING, MAX_SLIDE_TEXT } from "../../../../../shared/report/report-limit.ts"
import { visibleTextLengthOf } from "../draft.ts"

/**
 * `badHeading` は見出しが空・`MAX_SLIDE_HEADING` 字を超える・疑問文のスライドの数、
 * `longText` は `text` の `Paragraph` が見える字数で `MAX_SLIDE_TEXT` 字を超えるスライドの数。
 */
export function slideProseCounts(components: readonly A2uiReportComponent[]): {
  readonly badHeading: number
  readonly longText: number
} {
  const byId = a2uiPartsById(components)
  const root = byId.get(A2UI_ROOT_ID)
  const slides =
    root?.component === "Report"
      ? root.children.flatMap((id) => {
          const part = byId.get(id)
          return part?.component === "Slide" ? [part] : []
        })
      : []
  return {
    badHeading: slides.filter((slide) => isBadSlideHeading(slide.heading)).length,
    longText: slides.filter((slide) => {
      const text = slide.text === undefined ? undefined : byId.get(slide.text)
      return text?.component === "Paragraph" && visibleTextLengthOf(text.text) > MAX_SLIDE_TEXT
    }).length,
  }
}

function isBadSlideHeading(heading: string): boolean {
  const trimmed = heading.trim()
  return trimmed === "" || [...trimmed].length > MAX_SLIDE_HEADING || /[?？]$/.test(trimmed)
}
