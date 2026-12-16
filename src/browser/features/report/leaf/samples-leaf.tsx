// `Samples`（計測値の分布）を Markdown に戻さず直接描く。
// 位置と字は samplesLayoutOf が決め、ここは SVG に写すだけ。字の大きさは包みの Text から継がせる。

import type { ReactElement } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import { Text } from "../../../components/ui/text/text.tsx"
import { percent } from "../renderer/gauge-layout.ts"
import {
  type SamplesLayout,
  type SamplesLineKind,
  samplesLayoutOf,
  type ValueAxisLine,
} from "../renderer/samples-layout.ts"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

const LINE_CLASS_NAMES = {
  median: { line: styles["samples-median"], label: styles["samples-median-label"] },
  target: { line: styles["samples-target"], label: styles["samples-target-label"] },
  secondTarget: {
    line: styles["samples-second-target"],
    label: styles["samples-target-label"],
  },
} satisfies Record<SamplesLineKind, { readonly line: string; readonly label: string }>

const LABEL_OFFSET = { start: 6, end: -6 } as const satisfies Record<
  ValueAxisLine["anchor"],
  number
>

type ValueAxisLayout = Extract<SamplesLayout, { readonly axis: "value" }>

type OrderAxisLayout = Extract<SamplesLayout, { readonly axis: "order" }>

export function SamplesLeaf(props: {
  readonly part: A2uiReportPart<"Samples">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  const layout = samplesLayoutOf(part)
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["samples"]}>
        <Text element="p" size="label" tone="inherit" weight="inherit" className="">
          {layout.axis === "order" ? (
            <OrderAxisPlot layout={layout} />
          ) : (
            <ValueAxisPlot layout={layout} />
          )}
        </Text>
      </div>
    </FoldedLeafFrame>
  )
}

function ValueAxisPlot(props: { readonly layout: ValueAxisLayout }): ReactElement {
  const { layout } = props
  return (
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
          className={dotClassOf(point)}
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
            {line.offText !== "" && (
              <tspan className={styles["samples-off-target-label"]}>・{line.offText}</tspan>
            )}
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
  )
}

function dotClassOf(point: { readonly offTarget: boolean }): string {
  return point.offTarget ? styles["samples-off-target-dot"] : styles["samples-dot"]
}

/** 左の目盛りの字・点の面・右の線の名前を3つの SVG に分け、面だけを幅に合わせて伸ばす。 */
function OrderAxisPlot(props: { readonly layout: OrderAxisLayout }): ReactElement {
  const { layout } = props
  return (
    <span className={styles["samples-order"]} role="img" aria-label={layout.description}>
      <svg
        className={styles["samples-plot"]}
        width={layout.tickColumnWidth}
        height={layout.height}
        aria-hidden
      >
        {layout.valueTicks.map((tick) => (
          <text
            key={tick.key}
            className={styles["samples-quiet"]}
            x={layout.tickColumnWidth}
            dx={LABEL_OFFSET.end}
            y={tick.textY}
            textAnchor="end"
          >
            {tick.text}
          </text>
        ))}
      </svg>
      <svg className={styles["samples-order-plot"]} width="100%" height={layout.height} aria-hidden>
        <text className={styles["samples-quiet"]} x={0} y={layout.axisNameY}>
          {layout.axisName}
        </text>
        {layout.valueTicks.map((tick) => (
          <line
            key={tick.key}
            className={styles["samples-axis"]}
            x1={0}
            x2="100%"
            y1={tick.y}
            y2={tick.y}
          />
        ))}
        {layout.runTicks.map((tick) => (
          <text
            key={tick.key}
            className={
              tick.offTarget ? styles["samples-off-target-label"] : styles["samples-quiet"]
            }
            x={percent(tick.at)}
            y={layout.runTickY}
            textAnchor="middle"
          >
            {tick.text}
          </text>
        ))}
        <text className={styles["samples-quiet"]} x="100%" y={layout.runAxisNameY} textAnchor="end">
          {layout.runAxisName}
        </text>
        {layout.lines.map((line) => (
          <line
            key={line.kind}
            data-line={line.kind}
            className={LINE_CLASS_NAMES[line.kind].line}
            x1={0}
            x2="100%"
            y1={line.y}
            y2={line.y}
          />
        ))}
        {layout.points.map((point) => (
          <circle
            key={point.key}
            className={dotClassOf(point)}
            cx={percent(point.at)}
            cy={point.cy}
            r={layout.dotRadius}
          />
        ))}
        {layout.offLabels.map((label) => (
          <text
            key={label.key}
            className={styles["samples-off-target-label"]}
            x={percent(label.at)}
            y={label.y}
            textAnchor="middle"
          >
            {label.text}
          </text>
        ))}
      </svg>
      <svg
        className={styles["samples-plot"]}
        width={layout.labelColumnWidth}
        height={layout.height}
        aria-hidden
      >
        {layout.lines.map((line) => (
          <text
            key={line.kind}
            className={LINE_CLASS_NAMES[line.kind].label}
            x={LABEL_OFFSET.start}
            y={line.labelY}
          >
            {line.text}
          </text>
        ))}
      </svg>
    </span>
  )
}
