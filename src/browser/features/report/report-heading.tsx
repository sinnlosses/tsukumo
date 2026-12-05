// レポートの見出しの要素の段を1か所に持つ。書く側は `ReportHeading` を描き、拾う側と CSS は `REPORT_HEADING_TAG` の要素で選ぶ。
// ページの本物の `h2` は依頼の見出しなので、レポートの節はそのすぐ下の `h3`、小節は `h4` に置く。

import type { JSX, ReactElement } from "react"

export const REPORT_HEADING_TAG = { section: "h3", sub: "h4" } as const

type ReportHeadingProps = JSX.IntrinsicElements["h3"] & {
  readonly level: keyof typeof REPORT_HEADING_TAG
}

export function ReportHeading(props: ReportHeadingProps): ReactElement {
  const { level, ...rest } = props
  const Tag = REPORT_HEADING_TAG[level]
  return <Tag {...rest} />
}
