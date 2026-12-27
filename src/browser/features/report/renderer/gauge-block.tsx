// レポートの ```number-line / ```bullet フェンスの中身（`GaugeSpec` を JSON で書いたもの）を自前の SVG で描く。
// 位置は SVG 属性の百分率で置き、字は画面の画素のまま幅に追従する。色は `--accent` の濃淡だけ。

import clsx from "clsx"
import type { ReactElement } from "react"

import { type GaugeSpec, gaugeSpecSchema } from "../../../../shared/report/plot-gauge.ts"
import { parseJsonWith } from "../../../../shared/utils/parse-json.ts"
import { Text } from "../../../components/ui/text/text.tsx"
import styles from "./gauge-block.module.css"
import { type GaugeAnchor, gaugeLayoutOf, percent } from "./gauge-layout.ts"
import { TargetVerdictMark } from "./target-verdict-mark.tsx"

type GaugeBlockProps = {
  /** フェンスの中身（`GaugeSpec` の JSON）。 */
  readonly spec: string
}

const BAND_OPACITY_DARKEST = 0.3
const BAND_OPACITY_RANGE = 0.18

/** 行の上端から、値と達否の印の並び（高さは `.verdict-row`）の上端まで。 */
const VERDICT_ROW_TOP = 54

/** SVG の `text-anchor` と同じ寄せになる、並びの幅に対する横のずれ。 */
const ANCHOR_SHIFT = {
  start: "0%",
  middle: "-50%",
  end: "-100%",
} as const satisfies Record<GaugeAnchor, string>

export function GaugeBlock(props: GaugeBlockProps): ReactElement {
  const spec = parseSpec(props.spec)
  if (spec === undefined) {
    return <pre>{props.spec}</pre>
  }
  const layout = gaugeLayoutOf(spec)

  if (layout.kind === "numberLine") {
    return (
      <svg
        className={clsx(styles["gauge"], styles["gauge-frame"])}
        role="img"
        aria-label={layout.title}
        height={layout.height}
        data-gauge="number-line"
      >
        <line
          className={styles["gauge-axis"]}
          x1={percent(layout.minAt)}
          x2={percent(layout.maxAt)}
          y1={34}
          y2={34}
        />
        {layout.points.map((point) => (
          <g key={point.key}>
            <circle className={styles["gauge-point"]} cx={percent(point.at)} cy={34} r={5} />
            {point.labelled && (
              <text
                className={styles["gauge-text"]}
                x={percent(point.at)}
                y={18}
                textAnchor={point.anchor}
              >
                {point.text}
              </text>
            )}
          </g>
        ))}
        <text
          className={styles["gauge-quiet"]}
          x={percent(layout.unitName.at)}
          y={layout.unitName.y}
          textAnchor={layout.unitName.anchor}
        >
          {layout.unitName.text}
        </text>
      </svg>
    )
  }

  return (
    <div className={clsx(styles["gauge-frame"], styles["bullet-frame"])}>
      <svg
        className={styles["gauge"]}
        role="img"
        aria-label={layout.title}
        height={layout.height}
        data-gauge="bullet"
      >
        {layout.rows.map((row) => (
          <g key={row.key}>
            <text className={styles["gauge-text"]} x={percent(layout.minAt)} y={row.top + 14}>
              {row.label}
            </text>
            <text
              className={styles["gauge-quiet"]}
              x={percent(row.targetAt)}
              y={row.top + 30}
              textAnchor={row.targetAnchor}
            >
              {row.targetText}
            </text>
            {row.bands.map((band) => (
              <rect
                key={band.key}
                className={styles["gauge-band"]}
                x={percent(band.from)}
                width={percent(Math.max(0, band.to - band.from))}
                y={row.top + 36}
                height={16}
                style={{ opacity: BAND_OPACITY_DARKEST - band.shade * BAND_OPACITY_RANGE }}
              />
            ))}
            <rect
              className={styles["gauge-value"]}
              x={percent(layout.minAt)}
              width={percent(Math.max(0, row.valueAt - layout.minAt))}
              y={row.top + 41}
              height={6}
            />
            <line
              className={styles["gauge-target"]}
              x1={percent(row.targetAt)}
              x2={percent(row.targetAt)}
              y1={row.top + 34}
              y2={row.top + 54}
            />
            {row.verdict.kind === "none" && (
              <text
                className={styles["gauge-text"]}
                x={percent(row.valueAt)}
                y={row.top + 68}
                textAnchor={row.valueAnchor}
              >
                {row.valueText}
              </text>
            )}
          </g>
        ))}
        <text className={styles["gauge-quiet"]} x={percent(layout.minAt)} y={layout.axisTextY}>
          {layout.minText}
        </text>
        <text
          className={styles["gauge-quiet"]}
          x={percent(layout.maxAt)}
          y={layout.axisTextY}
          textAnchor="end"
        >
          {layout.maxText}
        </text>
        <text
          className={styles["gauge-quiet"]}
          x={percent(layout.unitName.at)}
          y={layout.unitName.y}
          textAnchor={layout.unitName.anchor}
        >
          {layout.unitName.text}
        </text>
      </svg>
      {layout.rows.map(
        (row) =>
          row.verdict.kind === "verdict" && (
            <div
              key={row.key}
              className={styles["verdict-row"]}
              style={{
                top: row.top + VERDICT_ROW_TOP,
                left: percent(row.valueAt),
                transform: verdictRowShift(row.valueAt, row.valueAnchor),
              }}
            >
              <Text
                element="span"
                size="label"
                tone="ink-soft"
                weight="normal"
                className={styles["verdict-text"]}
              >
                {row.valueAnchor !== "end" && row.valueText}
                <TargetVerdictMark verdict={row.verdict.verdict} gap={row.verdict.gap} />
                {row.valueAnchor === "end" && row.valueText}
              </Text>
            </div>
          ),
      )}
    </div>
  )
}

/** 図の外へ出た字は切れて別の数に読めるので、桁の多い並びも図の幅（`.bullet-frame` の 100cqi）の内側に留める。 */
function verdictRowShift(at: number, anchor: GaugeAnchor): string {
  const toLeftEdge = `${String(-at * 100)}cqi`
  const toRightEdge = `${String((1 - at) * 100)}cqi - 100%`
  return `translateX(clamp(${toLeftEdge}, ${ANCHOR_SHIFT[anchor]}, ${toRightEdge}))`
}

function parseSpec(source: string): GaugeSpec | undefined {
  return parseJsonWith(gaugeSpecSchema, source)
}
