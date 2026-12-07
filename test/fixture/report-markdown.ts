import type { LeafComponent } from "../../src/shared/report/report-block.ts"

export const section = <Block extends LeafComponent>(
  blocks: readonly Block[],
  heading = "",
): { readonly heading: string; readonly blocks: readonly Block[] } => ({
  heading,
  blocks,
})
export const reportMarkdownText = (value: string): LeafComponent => ({
  kind: "text",
  text: value,
  fold: "",
  aside: "",
})
/** 本体の下に番号つきの題の行を添えた、Markdown の図の包み。 */
export const captionedFigureMarkdown = (
  body: string,
  caption: string,
  { ordinal = 1, fit = true }: { readonly ordinal?: number; readonly fit?: boolean } = {},
): string =>
  `<div class="${fit ? "captioned captioned-fit" : "captioned"}">${body}<div class="caption">` +
  `<span class="caption-number">図${String(ordinal)}</span>` +
  `${caption === "" ? "" : `<span class="caption-text">${caption}</span>`}</div></div>`
type StatItem = Extract<LeafComponent, { readonly kind: "stats" }>["items"][number]
export const statItem: StatItem = {
  before: "",
  value: "",
  total: "",
  label: "",
  series: [],
  better: "",
  target: "",
  targetGap: "",
  change: "",
}
