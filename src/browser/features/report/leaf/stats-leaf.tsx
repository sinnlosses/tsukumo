// `Stats`（数のカードの並び）を Markdown に戻さず直接描く。
// 前の値の色・折れ線・帯の幅・目標の達否は `statLayoutOf` が決め、ここは描くだけ。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { htmlInlineSegments } from "../../../../shared/report/report-inline-markdown.ts"
import type { MainViewKeyFigure } from "../../../domain/main-view/main-view-surface-shape.ts"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import {
  STAT_SPARK_HEIGHT,
  STAT_SPARK_RADIUS,
  STAT_SPARK_WIDTH,
  type StatLayout,
  statLayoutOf,
} from "../domain/stat-layout.ts"
import { InlineCodeText, statsLeafClassNames } from "../markdown.tsx"
import { PhrasedText } from "../renderer/phrased-text.tsx"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type StatItem = MainViewKeyFigure

const BEFORE_CLASS_NAMES = {
  plain: statsLeafClassNames.statBefore,
  better: clsx(statsLeafClassNames.statBefore, statsLeafClassNames.statBetter),
  worse: clsx(statsLeafClassNames.statBefore, statsLeafClassNames.statWorse),
} as const satisfies Record<StatLayout["beforeTone"], string>

const CHANGE_CLASS_NAMES = {
  plain: statsLeafClassNames.statChange,
  better: clsx(statsLeafClassNames.statChange, statsLeafClassNames.statChangeBetter),
  worse: clsx(statsLeafClassNames.statChange, statsLeafClassNames.statChangeWorse),
} as const satisfies Record<StatLayout["beforeTone"], string>

const CHANGE_ARROWS = { up: "▲ ", down: "▼ ", none: "" } as const

/** 項目数（3 か 4）の class。列数が項目数の全部か約数になる。 */
const COUNT_CLASS_NAMES = new Map([
  [3, statsLeafClassNames.statsOf3],
  [4, statsLeafClassNames.statsOf4],
])

export function StatsLeaf(props: {
  readonly part: A2uiReportPart<"Stats">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  return (
    <FoldedLeafFrame value={value} title="" fit={false} fold={part.fold} swap={false}>
      <StatCards items={part.items} />
    </FoldedLeafFrame>
  )
}

export function StatCards(props: { readonly items: readonly StatItem[] }): ReactElement {
  const wide = props.items.some((item) => statLayoutOf(item).wide)
  return (
    <div
      className={clsx(
        statsLeafClassNames.stats,
        COUNT_CLASS_NAMES.get(props.items.length),
        wide && statsLeafClassNames.statsWide,
      )}
    >
      {props.items.map((item, index) => (
        <Stat key={`${String(index)}:${item.label}`} item={item} />
      ))}
    </div>
  )
}

function Stat(props: { readonly item: StatItem }): ReactElement {
  const { item } = props
  const layout = statLayoutOf(item)
  const missed = layout.target.kind === "target" && layout.target.verdict === "missed"
  const before = item.before.trim() !== "" && (
    <span className={BEFORE_CLASS_NAMES[layout.beforeTone]}>
      <AffixedCodeText lead="" text={item.before} tail=" →" />
    </span>
  )
  return (
    <div className={clsx(statsLeafClassNames.stat, missed && statsLeafClassNames.statMissed)}>
      <div className={statsLeafClassNames.statName}>
        <InlineCodeText text={item.label} />
      </div>
      <div className={statsLeafClassNames.statValueRow}>
        {before}
        <b
          style={layout.valueWidth >= 1 ? { "--report-stat-width": layout.valueWidth } : undefined}
        >
          <InlineCodeText text={item.value} />
          {item.total.trim() !== "" && (
            <span className={statsLeafClassNames.statTotal}>
              <AffixedCodeText lead=" / " text={item.total} tail="" />
            </span>
          )}
        </b>
      </div>
      {(layout.change.kind === "change" ||
        layout.meter.kind === "meter" ||
        layout.spark.kind !== "none") && (
        <div className={statsLeafClassNames.statFoot}>
          {layout.change.kind === "change" && (
            <span className={CHANGE_CLASS_NAMES[layout.change.tone]}>
              <AffixedCodeText
                lead={CHANGE_ARROWS[layout.change.arrow]}
                text={item.change}
                tail=""
              />
            </span>
          )}
          {layout.meter.kind === "meter" && (
            <span className={statsLeafClassNames.statMeter} aria-hidden="true">
              <span
                className={statsLeafClassNames.statMeterFill}
                style={{ width: `${String(layout.meter.percent)}%` }}
              />
            </span>
          )}
          {layout.spark.kind !== "none" && (
            <span className={statsLeafClassNames.statTrend}>
              <Spark spark={layout.spark} />
            </span>
          )}
        </div>
      )}
      {layout.target.kind === "target" && <TargetLine item={item} target={layout.target} />}
    </div>
  )
}

const TARGET_DIRECTION_WORDS = {
  up: " 以上",
  down: " 以下",
  "": "",
} as const satisfies Record<StatItem["better"], string>

const VERDICT_MARKS = {
  met: { lead: "✓ 達成", className: statsLeafClassNames.statVerdictMet },
  missed: { lead: "✕ 未達", className: statsLeafClassNames.statVerdictMissed },
} as const

/** label の下の目標の行と、比べられたときの達否の印。 */
function TargetLine(props: {
  readonly item: StatItem
  readonly target: Extract<StatLayout["target"], { kind: "target" }>
}): ReactElement {
  const { item, target } = props
  const { verdict } = target
  return (
    <div className={statsLeafClassNames.statTarget}>
      <AffixedCodeText
        lead="目標 "
        text={item.target}
        tail={directionTailOf(item.target, item.better)}
      />
      {verdict !== "unknown" && <Verdict verdict={verdict} gap={item.targetGap} />}
    </div>
  )
}

/** better が言う「以上」「以下」。target が既にその語で終わっているときは重ねない。 */
function directionTailOf(target: string, better: StatItem["better"]): string {
  const tail = TARGET_DIRECTION_WORDS[better]
  return tail !== "" && target.trimEnd().endsWith(tail.trim()) ? "" : tail
}

function Verdict(props: {
  readonly verdict: keyof typeof VERDICT_MARKS
  readonly gap: string
}): ReactElement {
  const { lead, className } = VERDICT_MARKS[props.verdict]
  return (
    <span className={clsx(statsLeafClassNames.statVerdict, className)}>
      {props.gap.trim() === "" ? lead : `${lead} ${props.gap}`}
    </span>
  )
}

/**
 * 前後に字を足した1行の字。inline code が無ければ、文節の境目と数と単位の塊の境目だけで text ノードを分ける
 * （text ノードが割れると、字の送りが半画素ずれる）。
 */
function AffixedCodeText(props: {
  readonly lead: string
  readonly text: string
  readonly tail: string
}): ReactElement {
  const [only, ...others] = htmlInlineSegments(props.text)
  if (only?.kind === "text" && others.length === 0) {
    return <PhrasedText text={`${props.lead}${only.value}${props.tail}`} />
  }
  return (
    <>
      {props.lead}
      <InlineCodeText text={props.text} />
      {props.tail}
    </>
  )
}

function Spark(props: { readonly spark: StatLayout["spark"] }): ReactElement {
  const { spark } = props
  if (spark.kind === "none") {
    return <></>
  }
  return (
    <svg
      viewBox={`0 0 ${String(STAT_SPARK_WIDTH)} ${String(STAT_SPARK_HEIGHT)}`}
      aria-hidden="true"
    >
      <polyline points={spark.points.map(({ x, y }) => `${String(x)},${String(y)}`).join(" ")} />
      <circle cx={spark.last.x} cy={spark.last.y} r={STAT_SPARK_RADIUS} />
    </svg>
  )
}
