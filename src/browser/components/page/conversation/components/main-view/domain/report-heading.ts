// 本文の DOM から読める見出し（`REPORT_HEADING_TAG` の節と小節）を拾う。
// 見出しの一覧と読み位置が同じ見出しの並びを数えるために、拾い方を1か所に置く。

import { REVEAL_PENDING_ATTRIBUTE } from "../../../../../../domain/reveal/start-pop.ts"
import { detailBlockClassName } from "../../../../../../features/report/markdown.tsx"
import { REPORT_HEADING_TAG } from "../../../../../../features/report/report-heading.tsx"

const HEADING_SELECTOR = `.${detailBlockClassName} :is(${REPORT_HEADING_TAG.section}, ${REPORT_HEADING_TAG.sub})`

/** 節の欄の入れ物が欄の ID を持つ属性（`Report` が付ける）。 */
const SECTION_ATTRIBUTE = "data-report-section"

/** 草稿の面の入れ物が付ける属性。草稿の見出しは目次にも読み位置にも数えない。 */
export const REPORT_DRAFT_ATTRIBUTE = "data-report-draft"

/** 目次の見出し1つ。`section` は `##`、`sub` は `###` と、節の中で書かれた余分な `##`。 */
export type OutlineItem = {
  readonly element: HTMLElement
  readonly level: "section" | "sub"
  readonly text: string
}

/** 畳んだ `<details>` の中と、演出がまだ出していない節の中と、草稿の面の中と、`hidden` の中を除いた見出し。 */
export function readableHeadings(content: HTMLElement): readonly HTMLElement[] {
  return [...content.querySelectorAll<HTMLElement>(HEADING_SELECTOR)].filter(
    (heading) =>
      heading.closest("details:not([open])") === null &&
      heading.closest(`[${REVEAL_PENDING_ATTRIBUTE}="pending"]`) === null &&
      heading.closest(`[${REPORT_DRAFT_ATTRIBUTE}]`) === null &&
      heading.closest("[hidden]") === null,
  )
}

/**
 * 目次の行にする見出し。見出しのある節の欄（`headedSectionIds`）の最初の節の見出しが `section`。
 * 欄の中のほかの見出しは `sub`、欄の外と見出しの無いセクションの欄の中では、見出しの要素の段がそのまま行の段になる。
 */
export function readableOutlineItems(
  content: HTMLElement,
  headedSectionIds: readonly number[],
): readonly OutlineItem[] {
  const items: OutlineItem[] = []
  const seenRegions = new Set<Element>()
  for (const element of readableHeadings(content)) {
    const text = element.textContent.trim()
    const isSection = element.matches(REPORT_HEADING_TAG.section)
    const region = element.closest<HTMLElement>(`[${SECTION_ATTRIBUTE}]`)
    const id = Number(region?.getAttribute(SECTION_ATTRIBUTE))
    if (region === null || !headedSectionIds.includes(id)) {
      items.push({ element, level: isSection ? "section" : "sub", text })
      continue
    }
    const isFirst = !seenRegions.has(region)
    seenRegions.add(region)
    items.push({ element, level: isFirst && isSection ? "section" : "sub", text })
  }
  return items
}
