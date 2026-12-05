// `ChartGrid`（目盛りを揃えた小さな図の格子）を Markdown に戻さず直接描く。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import { FigureCaptionScope, FigureFence, InlineCodeText, useCaptionedScope } from "../markdown.tsx"
import { chartGridConfigsOf } from "../report-diagram-markdown.ts"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

export function ChartGridLeaf(props: {
  readonly part: A2uiReportComponent
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  if (part.component !== "ChartGrid") {
    return <></>
  }
  const panels = chartGridConfigsOf({ ...part, kind: "chartGrid" })
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["chart-grid"]} data-chart-grid={String(panels.length)}>
        {panels.map((panel, index) => (
          <ChartGridPanel
            key={`${String(index)}:${panel.heading}`}
            heading={panel.heading}
            spec={JSON.stringify(panel.config)}
          />
        ))}
      </div>
    </FoldedLeafFrame>
  )
}

/** 格子の1枠。グラフの名前は外の題の行に枠の見出しを足したもの。 */
function ChartGridPanel(props: { readonly heading: string; readonly spec: string }): ReactElement {
  const { captionId, caption } = useCaptionedScope()
  return (
    <figure className={styles["chart-grid-panel"]} aria-labelledby={captionId}>
      <figcaption id={captionId} className={styles["chart-grid-heading"]}>
        <InlineCodeText text={props.heading} />
      </figcaption>
      <FigureCaptionScope caption={caption}>
        <FigureFence language="chart" spec={props.spec} />
      </FigureCaptionScope>
    </figure>
  )
}
