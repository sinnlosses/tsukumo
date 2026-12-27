// レポートの ```histogram フェンスの中身（`HistogramSpec` を JSON で書いたもの）を自前の SVG で描く。
// 横の位置は SVG 属性の百分率で置き、字は画面の画素のまま幅に追従する。色は `--accent` の濃淡だけ。

import clsx from "clsx"
import type { ReactElement } from "react"

import {
  type HistogramSpec,
  histogramSpecSchema,
} from "../../../../shared/report/plot-histogram.ts"
import { parseJsonWith } from "../../../../shared/utils/parse-json.ts"
import { percent } from "./gauge-layout.ts"
import { histogramLayoutOf } from "./histogram-layout.ts"
import styles from "./plot-figure.module.css"

const MEDIAN_TEXT_Y = 30
const MEDIAN_LINE_TOP = 36

type HistogramBlockProps = {
  /** フェンスの中身（`HistogramSpec` の JSON）。 */
  readonly spec: string
}

export function HistogramBlock(props: HistogramBlockProps): ReactElement {
  const spec = parseSpec(props.spec)
  if (spec === undefined) {
    return <pre>{props.spec}</pre>
  }
  const layout = histogramLayoutOf(spec)
  return (
    <svg
      className={clsx(styles["plot"], styles["plot-left-ticks"])}
      role="img"
      aria-label={layout.title}
      height={layout.height}
      data-plot="histogram"
    >
      {layout.countTicks.map((tick) => (
        <g key={tick.key}>
          <line
            className={styles["plot-grid"]}
            x1={percent(layout.minAt)}
            x2={percent(layout.maxAt)}
            y1={tick.y}
            y2={tick.y}
          />
          <text
            className={styles["plot-quiet"]}
            x={percent(0)}
            dx={-6}
            y={tick.y}
            textAnchor="end"
            dominantBaseline="middle"
          >
            {tick.text}
          </text>
        </g>
      ))}
      <text
        className={styles["plot-quiet"]}
        x={percent(layout.countName.at)}
        y={layout.countName.y}
        textAnchor={layout.countName.anchor}
      >
        {layout.countName.text}
      </text>
      <text
        className={styles["plot-text"]}
        x={percent(layout.medianAt)}
        y={MEDIAN_TEXT_Y}
        textAnchor={layout.medianAnchor}
      >
        {layout.medianText}
      </text>
      <line
        className={styles["plot-median"]}
        x1={percent(layout.medianAt)}
        x2={percent(layout.medianAt)}
        y1={MEDIAN_LINE_TOP}
        y2={layout.plotBottom}
      />
      {layout.bars.map((bar) => (
        <rect
          key={bar.key}
          className={styles["plot-bar"]}
          x={percent(bar.at)}
          width={percent(bar.width)}
          y={bar.top}
          height={bar.height}
        />
      ))}
      <line
        className={styles["plot-axis"]}
        x1={percent(layout.minAt)}
        x2={percent(layout.maxAt)}
        y1={layout.plotBottom}
        y2={layout.plotBottom}
      />
      {layout.boundaryTicks.map((tick) => (
        <g key={tick.key}>
          <line
            className={styles["plot-axis"]}
            x1={percent(tick.at)}
            x2={percent(tick.at)}
            y1={layout.plotBottom}
            y2={layout.plotBottom + 4}
          />
          <text
            className={styles["plot-quiet"]}
            x={percent(tick.at)}
            y={layout.axisTextY}
            textAnchor="middle"
          >
            {tick.text}
          </text>
        </g>
      ))}
      <text
        className={styles["plot-quiet"]}
        x={percent(layout.valueName.at)}
        y={layout.valueName.y}
        textAnchor={layout.valueName.anchor}
      >
        {layout.valueName.text}
      </text>
      <text className={styles["plot-quiet"]} x={percent(layout.minAt)} y={layout.noteY}>
        {layout.noteText}
      </text>
    </svg>
  )
}

function parseSpec(source: string): HistogramSpec | undefined {
  return parseJsonWith(histogramSpecSchema, source)
}
