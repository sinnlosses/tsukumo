// `Compare`（2つを左右に並べて見比べる）を Markdown に戻さず直接描く。
// 対等（versus）で両側が箇条なら、見出しと箇条の札（Markdown の `compare` と同じ見た目）。
// ほかは側ごとに画像・コード・箇条・mermaid・graph・svg を並べ、前後（before-after）は見出しを札にして（無ければ「前」「後」）間に矢印を置く。
// 両側が画像のときだけ見せ方の口を持つ包みにし、「重ねる」は前後でだけ出す。

import clsx from "clsx"
import { type ReactElement, use } from "react"
import { uniqueBy } from "remeda"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { formatImageRegion } from "../../../../shared/report/report-image.ts"
import { fencedMarkdown } from "../../../../shared/report/report-inline-markdown.ts"
import {
  type ReportImageSource,
  reportImageProps,
} from "../../../domain/report/report-image-source.ts"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { comparisonImageAltOf } from "../domain/comparison-image-alt.ts"
import { compareGraphDrawingsOf, type GraphDrawing } from "../domain/graph-drawing.ts"
import {
  CodeFence,
  compareLeafClassNames,
  diffLines,
  figureClassName,
  FoldedList,
  InlineCodeText,
  Markdown,
  MermaidFigure,
  type SideLineDiff,
  sideLines,
  type SwapSettings,
  SwapSideContext,
} from "../markdown.tsx"
import { CompareDiagramFrame } from "../renderer/compare-diagram-frame.tsx"
import { CompareSwapContext } from "../renderer/compare-swap.tsx"
import { FigureLegend, type FigureLegendEntry } from "../renderer/figure-legend-row.tsx"
import { RegionFrameMark } from "../renderer/region-frame.tsx"
import { GraphBrokenLineNote, GraphFigure, graphLegendEntriesOf } from "./graph-leaf.tsx"
import { PairViewContext } from "./pair-view-context.ts"
import { PairViewSwitch } from "./pair-view-switch.tsx"
import { PictureImage } from "./picture-leaf.tsx"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"
import { SvgFigureView, svgLegendEntriesOf } from "./svg-leaf.tsx"

type ComparePart = Extract<A2uiReportComponent, { readonly component: "Compare" }>

type CompareSide = ComparePart["sides"][number]

type SidePosition = "before" | "after"

const POSITIONS = ["before", "after"] as const satisfies readonly SidePosition[]

const BEFORE_AFTER_LABELS = { before: "前", after: "後" } as const satisfies Record<
  SidePosition,
  string
>

/** 対等な2つで見出しが空の側の、見本と拡大の面の札。 */
const VERSUS_FALLBACK_LABELS = { before: "左", after: "右" } as const satisfies Record<
  SidePosition,
  string
>

export function CompareLeaf(props: {
  readonly part: A2uiReportPart<"Compare">
  readonly value: LeafValue
  readonly imageSource: ReportImageSource
}): ReactElement {
  const part = props.part
  const pair = use(PairViewContext)
  const only = part.relation === "before-after" && pair.view !== "side" ? pair.view : undefined
  const [before, after] = part.sides
  if (before === undefined || after === undefined) {
    return <></>
  }
  if (part.relation === "versus" && part.sides.every((side) => side.kind === "points")) {
    return <PointsCompare part={part} value={props.value} />
  }
  const lineDiffs = lineDiffsOf(part.relation, before, after)
  const shown = only === undefined ? POSITIONS : [only]
  // 片側だけを見せても描き方が変わらないように、両側から決める。
  const graphDrawings = compareGraphDrawingsOf(
    part.relation,
    before.kind === "graph" ? before : undefined,
    after.kind === "graph" ? after : undefined,
  )
  const legendEntries = uniqueBy(
    [
      ...shown.flatMap((position) =>
        sideLegendEntriesOf({ before, after }[position], graphDrawings[position]),
      ),
      ...(lineDiffs === undefined ? [] : codeDiffLegendEntriesOf(lineDiffs, shown)),
    ],
    (entry) => entry.key,
  )
  const labels = POSITIONS.map((position, index) =>
    sideLabelOf(part.relation, position, part.sides[index]?.heading ?? ""),
  )
  const swap: false | SwapSettings = before.kind === "image" &&
    after.kind === "image" && {
      labels: {
        before: labels[0] || VERSUS_FALLBACK_LABELS.before,
        after: labels[1] || VERSUS_FALLBACK_LABELS.after,
      },
      overlay: part.relation === "before-after",
      markChange: part.relation === "before-after",
      pairView: only ?? "side",
      paperSwitch: part.relation === "before-after" && pair.ownerId !== undefined,
      stackSizes:
        part.relation === "before-after"
          ? {
              before: reportImageProps(props.imageSource, before.path).size,
              after: reportImageProps(props.imageSource, after.path).size,
            }
          : undefined,
    }
  const ownsSwitch = pair.ownerId === part.id
  // 画像の見比べは題があるときだけ見せ方の組を持つので、紙の切り替えをその組と同じ行に並べる
  const leadsSwap = swap !== false && props.value.captionNumber.kind !== "none"
  return (
    <>
      {ownsSwitch && !leadsSwap && <PairViewSwitch />}
      <FoldedLeafFrame
        value={props.value}
        title={part.title}
        fit={false}
        fold={part.fold}
        swap={swap}
        swapLead={ownsSwitch && leadsSwap ? <PairViewSwitch /> : undefined}
      >
        <CompareDiagramFrame
          className={clsx(
            figureClassName("compare-figure"),
            part.relation === "versus" && figureClassName("compare-versus"),
          )}
        >
          {only !== "after" && (
            <SideView
              position="before"
              label={labels[0] ?? ""}
              imageName={imageNameOf(part.relation, "before", labels[0] ?? "")}
              content={before}
              lineDiff={lineDiffs?.before}
              graphDrawing={graphDrawings.before}
              title={part.title}
              imageSource={props.imageSource}
            />
          )}
          {part.relation === "before-after" && only === undefined && (
            <div className={figureClassName("compare-arrow")} aria-hidden="true">
              →
            </div>
          )}
          {only !== "before" && (
            <SideView
              position="after"
              label={labels[1] ?? ""}
              imageName={imageNameOf(part.relation, "after", labels[1] ?? "")}
              content={after}
              lineDiff={lineDiffs?.after}
              graphDrawing={graphDrawings.after}
              title={part.title}
              imageSource={props.imageSource}
            />
          )}
        </CompareDiagramFrame>
        <CompareLegend
          entries={legendEntries}
          framed={
            part.relation === "before-after"
              ? shown.filter((position) =>
                  hasOwnFrame({ before, after }[position], props.imageSource),
                )
              : []
          }
          detectable={part.relation === "before-after" && shown.includes("after")}
        />
      </FoldedLeafFrame>
    </>
  )
}

/** 書き手が枠を渡していて、画像の `src` がある側か（札になる画像に枠は描かれない。読み込みの失敗は `CompareLegend` が除く）。 */
function hasOwnFrame(content: CompareSide, imageSource: ReportImageSource): boolean {
  return (
    content.kind === "image" &&
    content.region !== undefined &&
    reportImageProps(imageSource, content.path).src !== undefined
  )
}

/** 画素を比べて見つけた枠は `CompareSwap` が持つので、その内側に置く。 */
function CompareLegend(props: {
  readonly entries: readonly FigureLegendEntry[]
  readonly framed: readonly SidePosition[]
  /** 画素を比べて見つけた枠が見える並びか。 */
  readonly detectable: boolean
}): ReactElement {
  const { detected, missingSides } = use(CompareSwapContext)
  const found = props.detectable && detected.kind === "region"
  const framed = props.framed.filter((position) => !missingSides.includes(position))
  const side = found || framed.includes("after") ? "after" : framed[0]
  return (
    <FigureLegend
      entries={
        side === undefined
          ? props.entries
          : [
              ...props.entries,
              {
                key: `region:${side}`,
                mark: <RegionFrameMark side={side} />,
                label: "変わった場所",
              },
            ]
      }
    />
  )
}

type LineDiffPair = { readonly before: SideLineDiff; readonly after: SideLineDiff }

/** 前後の両側が code のときだけ行の差を取る。比べない（上限超え）なら `undefined`。 */
function lineDiffsOf(
  relation: ComparePart["relation"],
  before: CompareSide,
  after: CompareSide,
): LineDiffPair | undefined {
  if (relation !== "before-after" || before.kind !== "code" || after.kind !== "code") {
    return undefined
  }
  const aligned = diffLines(before.source, after.source)
  return aligned === undefined
    ? undefined
    : {
        before: { side: "before", lines: sideLines(aligned, "before") },
        after: { side: "after", lines: sideLines(aligned, "after") },
      }
}

function sideLegendEntriesOf(
  content: CompareSide,
  graphDrawing?: GraphDrawing,
): readonly FigureLegendEntry[] {
  switch (content.kind) {
    case "graph":
      return graphLegendEntriesOf(content, graphDrawing?.kind ?? "mermaid")
    case "svg":
      return svgLegendEntriesOf(content)
    case "image":
    case "code":
    case "points":
    case "mermaid":
      return []
  }
}

const LEGEND_CHANGE_WORDS = {
  before: { changed: "変えた", other: "消した", position: "前" },
  after: { changed: "変えた", other: "足した", position: "後" },
} as const satisfies Record<
  SidePosition,
  { readonly changed: string; readonly other: string; readonly position: string }
>

/** 印の付いた種別だけを語にする。印の行が1つも無い側は項目を出さない。`shown` は見えている側。 */
function codeDiffLegendEntriesOf(
  lineDiffs: LineDiffPair,
  shown: readonly SidePosition[],
): readonly FigureLegendEntry[] {
  return shown.flatMap((position) => {
    const changes = new Set(
      lineDiffs[position].lines.flatMap((line) =>
        line.kind === "line" && line.change !== "same" ? [line.change] : [],
      ),
    )
    const words = LEGEND_CHANGE_WORDS[position]
    const named = [
      ...(changes.has("changed") ? [words.changed] : []),
      ...(changes.has("removed") || changes.has("added") ? [words.other] : []),
    ]
    if (named.length === 0) {
      return []
    }
    const label = `${named.join("・")}行（${words.position}）`
    return [
      {
        key: `code:${position}:${label}`,
        mark: (
          <span
            className={
              position === "before"
                ? compareLeafClassNames.codeLegendBefore
                : compareLeafClassNames.codeLegendAfter
            }
            aria-hidden="true"
          />
        ),
        label,
      },
    ]
  })
}

/** 札は見出しそのもの。前後で見出しが空のときだけ「前」「後」にする。 */
function sideLabelOf(
  relation: ComparePart["relation"],
  position: SidePosition,
  heading: string,
): string {
  const trimmed = heading.trim()
  return relation === "before-after" && trimmed === "" ? BEFORE_AFTER_LABELS[position] : trimmed
}

/** 読み上げの名前。見出しだけの札になる前後の側は、名前に「前」「後」の位置を残す。 */
function imageNameOf(
  relation: ComparePart["relation"],
  position: SidePosition,
  label: string,
): string {
  if (relation === "versus") {
    return `${label || VERSUS_FALLBACK_LABELS[position]}の画面`
  }
  const word = BEFORE_AFTER_LABELS[position]
  return label === word ? `${word}の画面` : `${word}（${label}）の画面`
}

function PointsCompare(props: {
  readonly part: ComparePart
  readonly value: LeafValue
}): ReactElement {
  const { part } = props
  return (
    <FoldedLeafFrame
      value={props.value}
      title={part.title}
      fit={false}
      fold={part.fold}
      swap={false}
    >
      <div className={compareLeafClassNames.compare}>
        {part.sides.map(
          (side, index) =>
            side.kind === "points" && (
              <div
                key={`${String(index)}:${side.heading}`}
                className={compareLeafClassNames.compareSide}
              >
                <div className={compareLeafClassNames.compareHeading}>
                  <InlineCodeText text={side.heading} />
                </div>
                <FoldedList renderList={(items) => <ul>{items}</ul>}>
                  {side.points.map((point, pointIndex) => (
                    <li key={`${String(pointIndex)}:${point}`}>
                      <InlineCodeText text={point} />
                    </li>
                  ))}
                </FoldedList>
              </div>
            ),
        )}
      </div>
    </FoldedLeafFrame>
  )
}

function SideView(props: {
  readonly position: SidePosition
  readonly label: string
  readonly imageName: string
  readonly content: CompareSide
  /** 前後の両側が code のときの、この側の行の並び。 */
  readonly lineDiff?: SideLineDiff
  /** この側が `graph` のときの描き方。 */
  readonly graphDrawing?: GraphDrawing
  readonly title: string
  readonly imageSource: ReportImageSource
}): ReactElement {
  return (
    <SwapSideContext value={props.position}>
      <div className={figureClassName("compare-figure-side")} data-side={props.position}>
        {props.label !== "" && (
          <div className={figureClassName("compare-label")}>
            <InlineCodeText text={props.label} />
          </div>
        )}
        <SideContent
          content={props.content}
          lineDiff={props.lineDiff}
          graphDrawing={props.graphDrawing}
          imageLabel={props.imageName}
          title={props.title}
          imageSource={props.imageSource}
        />
      </div>
    </SwapSideContext>
  )
}

function SideContent(props: {
  readonly content: CompareSide
  readonly lineDiff?: SideLineDiff
  readonly graphDrawing?: GraphDrawing
  readonly imageLabel: string
  readonly title: string
  readonly imageSource: ReportImageSource
}): ReactElement {
  const { content } = props
  switch (content.kind) {
    case "image":
      return (
        <PictureImage
          imageSource={props.imageSource}
          path={content.path}
          alt={comparisonImageAltOf(props.imageLabel, props.title)}
          region={content.region === undefined ? undefined : formatImageRegion(content.region)}
        />
      )
    case "code":
      return props.lineDiff === undefined ? (
        <Markdown text={fencedMarkdown(content.language, content.source)} />
      ) : (
        <CodeFence
          language={content.language}
          path=""
          marks={[]}
          source={content.source}
          lineDiff={props.lineDiff}
        />
      )
    case "points":
      return (
        <ul>
          {content.points.map((point, index) => (
            <li key={`${String(index)}:${point}`}>
              <InlineCodeText text={point} />
            </li>
          ))}
        </ul>
      )
    case "mermaid":
      return <MermaidFigure source={content.source} />
    case "graph":
      // 前後の向きと縮尺をそろえるため、描き方は `Graph` の描き分けでなく両側から決める（カードの連鎖は紙が広いと横に並ぶ）。
      return (
        <>
          {props.graphDrawing !== undefined && <GraphFigure drawing={props.graphDrawing} />}
          <GraphBrokenLineNote source={content.source} />
        </>
      )
    case "svg":
      return <SvgFigureView figure={content} />
  }
}
