// `Graph`（名前とつながりの図）を Markdown に戻さず直接描く。

import clsx from "clsx"
import { Fragment, type ReactElement, use } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { readGraphSource } from "../../../../shared/report/graph-source.ts"
import type { ReportGraph } from "../../../../shared/report/report-block-diagram.ts"
import { plainInline } from "../../../../shared/report/report-inline-markdown.ts"
import { Text } from "../../../components/ui/text/text.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import type { CardChainItem } from "../domain/card-chain.ts"
import { type GraphDrawing, graphDrawingOf } from "../domain/graph-drawing.ts"
import {
  type FoldText,
  type GraphFoldDrawing,
  graphFoldDrawingOf,
} from "../domain/graph-fold-html.ts"
import { graphDashOf, graphLegendItemsOf } from "../domain/graph-mermaid-source.ts"
import {
  figureClassName,
  figureLegendMark,
  MermaidFigure,
  ZoomableSvgFigure,
} from "../markdown.tsx"
import { MarkerScopeContext } from "../marker-scope.ts"
import { FigureLegend, type FigureLegendEntry } from "../renderer/figure-legend-row.tsx"
import { PhrasedText } from "../renderer/phrased-text.tsx"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

export function GraphLeaf(props: {
  readonly part: A2uiReportPart<"Graph">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  const drawing = graphDrawingOf(part)
  return (
    <FoldedLeafFrame
      value={value}
      title={part.title}
      fit={drawing.kind === "fold"}
      fold={part.fold}
      swap={false}
    >
      <GraphFigure drawing={drawing} />
      <FigureLegend entries={graphLegendEntriesOf(part, drawing.kind)} />
      <GraphBrokenLineNote source={part.source} />
    </FoldedLeafFrame>
  )
}

/** 読めない行が残った図の下に出す、欠けた行の数。全部読めた図では何も出さない。 */
export function GraphBrokenLineNote(props: { readonly source: string }): ReactElement {
  const count = readGraphSource(props.source).brokenLines.length
  return (
    <>
      {count > 0 && (
        <Text
          element="p"
          size="label"
          tone="state-warn"
          weight="inherit"
          className={styles["graph-broken-line-note"] ?? ""}
        >
          {`読めなかった行 ${String(count)} 行`}
        </Text>
      )}
    </>
  )
}

/** 図だけを描く。凡例は `graphLegendEntriesOf` の項目を包む側が置く。 */
export function GraphFigure(props: { readonly drawing: GraphDrawing }): ReactElement {
  const { drawing } = props
  switch (drawing.kind) {
    case "chain":
      return <CardChainView chain={drawing.chain} />
    case "fold":
      return <FoldView drawing={graphFoldDrawingOf(drawing.figure)} />
    case "mermaid":
      return <MermaidFigure source={drawing.source} graph />
  }
}

export function graphLegendEntriesOf(
  graph: ReportGraph,
  drawnAs: GraphDrawing["kind"],
): readonly FigureLegendEntry[] {
  // カードの連鎖は形を描き分けないので、形の見本を出さない。
  return graphLegendItemsOf(graph, drawnAs !== "chain").map((item) => {
    const label = plainInline(item.label)
    return {
      key: `graph:${legendMarkNameOf(item)}:${label}`,
      mark: <LegendMark item={item} hexagon={drawnAs === "fold"} />,
      label,
    }
  })
}

function CardChainView(props: { readonly chain: readonly CardChainItem[] }): ReactElement {
  return (
    <ol className={figureClassName("card-chain")} aria-label="連鎖">
      {props.chain.map((item, index) =>
        item.kind === "card" ? (
          <li key={`${String(index)}:card`} className={cardClassName(item)}>
            {item.tone !== "none" && (
              <span className={cardToneClassName(item.tone)} aria-hidden="true" />
            )}
            <span className={figureClassName("card-chain-name")}>
              <PhrasedText text={plainInline(item.name)} />
            </span>
            {item.note !== "" && (
              <span className={figureClassName("card-chain-note")}>
                <PhrasedText text={plainInline(item.note)} />
              </span>
            )}
          </li>
        ) : (
          <li key={`${String(index)}:arrow`} className={arrowClassName(item)} aria-hidden="true">
            {item.label !== "" && (
              <span className={figureClassName("card-chain-edge")}>
                <PhrasedText text={plainInline(item.label)} />
              </span>
            )}
          </li>
        ),
      )}
    </ol>
  )
}

function cardClassName(item: Extract<CardChainItem, { readonly kind: "card" }>): string {
  return clsx(
    figureClassName("card-chain-card"),
    item.change !== "unchanged" && figureClassName(`card-chain-${item.change}`),
  )
}

function cardToneClassName(tone: Exclude<CardChainItem["tone"], "none">): string {
  return clsx(figureClassName("card-chain-tone"), figureClassName(`card-chain-tone-${tone}`))
}

function arrowClassName(item: Extract<CardChainItem, { readonly kind: "arrow" }>): string {
  return clsx(
    figureClassName("card-chain-arrow"),
    item.tone !== "none" && figureClassName(`card-chain-tone-${item.tone}`),
    item.change !== "unchanged" && figureClassName(`card-chain-${item.change}`),
  )
}

function FoldView(props: { readonly drawing: GraphFoldDrawing }): ReactElement {
  const { drawing } = props
  const markerScope = use(MarkerScopeContext)
  return (
    <ZoomableSvgFigure className={figureClassName("svg-figure")}>
      <svg
        data-graph=""
        viewBox={`0 0 ${String(drawing.width)} ${String(drawing.height)}`}
        width={drawing.width}
        height={drawing.height}
      >
        <defs>
          {drawing.markers.map((marker) => (
            <marker
              key={marker.id}
              id={`${markerScope}${marker.id}`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerUnits="userSpaceOnUse"
              markerWidth="10"
              markerHeight="10"
              orient="auto"
            >
              <path d="M0,0 L10,5 L0,10 z" data-tone={marker.tone} data-head={marker.head} />
            </marker>
          ))}
        </defs>
        {drawing.bands.map((band, index) => (
          <BandView key={`${String(index)}:band`} band={band} />
        ))}
        {drawing.paths.map((path, index) => (
          <polyline
            key={`${String(index)}:path`}
            points={path.points}
            markerEnd={`url(#${markerScope}${path.markerId})`}
            data-return={path.returns ? "" : undefined}
            data-tone={path.tone}
            data-change={path.change}
            strokeDasharray={path.dash}
          />
        ))}
        {drawing.boxes.map((box, index) => (
          <Fragment key={`${String(index)}:box`}>
            {box.body.kind === "polygon" ? (
              <polygon points={box.body.points} data-tone={box.tone} data-change={box.change} />
            ) : (
              <rect
                x={box.body.x}
                y={box.body.y}
                width={box.body.width}
                height={box.body.height}
                rx={box.body.rx}
                data-tone={box.tone}
                data-change={box.change}
              />
            )}
            {box.texts.map((text, at) => (
              <FoldTextView key={`${String(at)}:text`} text={text} />
            ))}
          </Fragment>
        ))}
        {drawing.connectors.map((connector, index) => (
          <Fragment key={`${String(index)}:connector`}>
            <circle cx={connector.cx} cy={connector.cy} r={connector.r} data-connector="" />
            <FoldTextView text={connector.letter} />
          </Fragment>
        ))}
        {drawing.paths.flatMap((path, index) =>
          path.labels.map((label, at) => (
            <FoldTextView key={`${String(index)}:${String(at)}:label`} text={label} />
          )),
        )}
      </svg>
    </ZoomableSvgFigure>
  )
}

function BandView(props: { readonly band: GraphFoldDrawing["bands"][number] }): ReactElement {
  const { band } = props
  return (
    <>
      <rect
        x={band.x}
        y={band.y}
        width={band.width}
        height={band.height}
        rx={band.rx}
        data-band=""
        data-tone={band.look.kind === "tone" ? band.look.tone : undefined}
        data-ground={band.look.kind === "ground" ? String(band.look.ground) : undefined}
      />
      {band.texts.map((text, index) => (
        <FoldTextView key={`${String(index)}:band-text`} text={text} />
      ))}
    </>
  )
}

function FoldTextView(props: { readonly text: FoldText }): ReactElement {
  const { text } = props
  return (
    <text
      x={text.x}
      y={text.y}
      fontSize={text.fontSize}
      textAnchor={text.anchor}
      data-sub={text.sub ? "" : undefined}
    >
      {plainInline(text.text)}
    </text>
  )
}

type GraphLegendItem = ReturnType<typeof graphLegendItemsOf>[number]

function legendMarkNameOf(item: GraphLegendItem): string {
  switch (item.kind) {
    case "shape":
      return `shape:${item.shape}`
    case "change":
      return `change:${item.change}`
    case "return":
      return "return"
    case "tone":
      return `tone:${item.tone}`
  }
}

/** 凡例の見本1つ。`hexagon` は分岐を六角形で描く図（帯の配置）の凡例。 */
function LegendMark(props: {
  readonly item: GraphLegendItem
  readonly hexagon: boolean
}): ReactElement {
  const { item, hexagon } = props
  const asHexagon = hexagon && item.kind === "shape" && item.shape === "decision"
  return (
    <>
      {asHexagon && (
        <svg
          className={figureClassName("graph-legend-shape-hexagon")}
          viewBox="0 0 20 12"
          aria-hidden="true"
          {...figureLegendMark.shape("hexagon")}
        >
          <polygon points="4,0.5 16,0.5 19.5,6 16,11.5 4,11.5 0.5,6" />
        </svg>
      )}
      {!asHexagon && (
        <span
          className={legendMarkClassName(item)}
          aria-hidden="true"
          {...legendMarkAttributes(item)}
        />
      )}
    </>
  )
}

/** 拡大の画像へ描き足すための、見本の形と線の型。 */
function legendMarkAttributes(item: GraphLegendItem) {
  if (item.kind === "shape") {
    return figureLegendMark.shape(item.shape)
  }
  return figureLegendMark.line(
    graphDashOf({
      change: item.kind === "change" ? item.change : "unchanged",
      returns: item.kind === "return",
      dashed: false,
    }),
  )
}

function legendMarkClassName(item: GraphLegendItem): string {
  switch (item.kind) {
    case "shape":
      return clsx(
        figureClassName("graph-legend-shape"),
        figureClassName(`graph-legend-shape-${item.shape}`),
      )
    case "change":
      return clsx(
        figureClassName("graph-legend-swatch"),
        figureClassName(`graph-legend-${item.change}`),
      )
    case "return":
      return clsx(figureClassName("graph-legend-swatch"), figureClassName("graph-legend-return"))
    case "tone":
      return clsx(
        figureClassName("graph-legend-swatch"),
        figureClassName(`graph-legend-tone-${item.tone}`),
      )
  }
}
