// `Samples`（計測値の分布）を Markdown に戻さず直接描く。
// 位置と字は samplesLayoutOf が決め、ここは SVG に写すだけ。字の大きさは包みの Text から継がせる。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import { Text } from "../../../components/ui/text/text.tsx"
import { percent } from "../renderer/gauge-layout.ts"
import { type SamplesLine, samplesLayoutOf } from "../renderer/samples-layout.ts"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

const LINE_CLASS_NAMES = {
  median: { line: styles["samples-median"], label: styles["samples-median-label"] },
  target: { line: styles["samples-target"], label: styles["samples-target-label"] },
} satisfies Record<SamplesLine["kind"], { readonly line: string; readonly label: string }>

const LABEL_OFFSET = { start: 6, end: -6 } as const satisfies Record<SamplesLine["anchor"], number>

export function SamplesLeaf(props: {
  readonly part: A2uiReportComponent
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  if (part.component !== "Samples") {
    return <></>
  }
  const layout = samplesLayoutOf(part)
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["samples"]}>
        <Text element="p" size="label" tone="inherit" weight="inherit" className="">
          <svg
            className={styles["samples-plot"]}
            width="100%"
            height={layout.height}
            role="img"
            aria-label={layout.description}
          >
            <line
              className={styles["samples-axis"]}
              x1={percent(layout.minAt)}
              x2={percent(layout.maxAt)}
              y1={layout.baseline}
              y2={layout.baseline}
            />
            {layout.ticks.map((tick) => (
              <g key={tick.key}>
                <line
                  className={styles["samples-axis"]}
                  x1={percent(tick.at)}
                  x2={percent(tick.at)}
                  y1={layout.baseline}
                  y2={layout.tickBottom}
                />
                <text
                  className={styles["samples-quiet"]}
                  x={percent(tick.at)}
                  y={layout.tickTextY}
                  textAnchor="middle"
                >
                  {tick.text}
                </text>
              </g>
            ))}
            {layout.points.map((point) => (
              <circle
                key={point.key}
                className={styles["samples-dot"]}
                cx={percent(point.at)}
                cy={point.cy}
                r={layout.dotRadius}
              />
            ))}
            {layout.lines.map((line) => (
              <g key={line.kind} data-line={line.kind}>
                <line
                  className={LINE_CLASS_NAMES[line.kind].line}
                  x1={percent(line.at)}
                  x2={percent(line.at)}
                  y1={line.top}
                  y2={layout.baseline}
                />
                <text
                  className={LINE_CLASS_NAMES[line.kind].label}
                  x={percent(line.at)}
                  dx={LABEL_OFFSET[line.anchor]}
                  y={line.labelY}
                  textAnchor={line.anchor}
                >
                  {line.text}
                </text>
              </g>
            ))}
            <text
              className={styles["samples-quiet"]}
              x={percent(layout.maxAt)}
              y={layout.axisNameY}
              textAnchor="end"
            >
              {layout.axisName}
            </text>
          </svg>
        </Text>
      </div>
    </FoldedLeafFrame>
  )
}
