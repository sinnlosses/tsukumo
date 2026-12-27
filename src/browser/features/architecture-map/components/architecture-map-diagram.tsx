// 地図の1枚の図を SVG で描く。箱は名前・下に summary・子を持つ箱は潜れる印、
// エッジは実際のものを実線＋本数、意図したものを破線＋ラベルで描く。
// 選んだ箱の縁は狐火の青緑、ずれのある箱とずれたエッジは赤。

import clsx from "clsx"
import { type CSSProperties, type KeyboardEvent, type ReactElement, useId, useState } from "react"

import type {
  MapView,
  MapViewBox,
  MapViewLane,
} from "../../../../shared/architecture-map/map-view.ts"
import type { BoxChangeCount } from "../../../../shared/report/report-map.ts"
import { clipText, clipWithEllipsis } from "../../../../shared/utils/clip-text.ts"
import { isActivationKey } from "../../../utils/activation-key.ts"
import type { MapLayer } from "../architecture-map-selection.ts"
import {
  edgeEndsOf,
  type MapBoxRect,
  type MapBoxTitle,
  type MapDiagramForm,
  type MapGeometry,
  mapGeometryOf,
  type MapLaneRect,
} from "../domain/architecture-map-geometry.ts"
import { type EdgeKind, type EdgeTone, edgeToneOf, labelInFront } from "../domain/map-edge-tone.ts"
import { layerRowsOf } from "../domain/map-layer-row-list.ts"
import { type ShadeStep, shadeStepsOf } from "../domain/map-layer-shade.ts"
import { signEdgesOf } from "../domain/map-sign-edge.ts"
import { type MapSinceViewed, NO_MAP_SINCE_VIEWED } from "../domain/map-since-viewed.ts"
import type { MiddleTags } from "../domain/report-middle-tag.ts"
import { middleTagsExtraHeightOf } from "../domain/report-minimap-tag.ts"
import styles from "./architecture-map-diagram.module.css"
import { LabelMark, labelPointOf } from "./map-edge-label.tsx"
import { LayerRows } from "./map-layer-row-list.tsx"
import { MiddleTagList } from "./report-minimap-tag.tsx"

type MiniTitle = { readonly fontSize: number; readonly limit: number }

/** 縮めた図の箱の名前の字の大きさ（図の座標の単位）と、切る字数。字数は `CELLS` のその形の箱の幅に収まる数。 */
const MINI_TITLES = {
  mini: { fontSize: 10, limit: 11 },
  report: { fontSize: 9, limit: 15 },
} as const satisfies Record<Exclude<MapDiagramForm, "full">, MiniTitle>

/** 縮めた格子の図は器の幅まで広げるが、この倍率で頭打ちにする（字が 14px を超えて矢印ごと大きくならないように）。 */
const MINI_MAX_SCALE = 1.4

/** 区画の組み方で縮めた図の、いちばん大きい名前の字の上限（px）。倍率の頭打ちをここから決める。 */
const LANE_MAX_FONT_PX = 14

/** 区画の色のトークン。`runtime` と `crosscut` は区画の定義の順にそれぞれの並びを巡る。 */
const RUNTIME_TONES = [
  "--chart-series-1",
  "--chart-series-3",
  "--chart-series-4",
  "--chart-series-5",
] as const
const CROSSCUT_TONES = ["--chart-series-6", "--chart-series-2"] as const
const EXTERNAL_TONE = "--ink-quiet"

export function ArchitectureMapDiagram(props: {
  readonly view: MapView
  readonly form: MapDiagramForm
  readonly selectedId?: string
  /** 会話のバッジに触れている箱。光らせる。 */
  readonly litId?: string
  /** 箱ごとの変えたファイルの件数（レポートのミニマップ）。渡すと、入っていない箱を薄くする。 */
  readonly changes?: ReadonlyMap<string, BoxChangeCount>
  /** 大の箱ごとの、変えた中の箱の札（レポートのミニマップ）。渡すと、その大の箱を縦に伸ばして札を並べる。 */
  readonly middleTags?: ReadonlyMap<string, MiddleTags>
  /** 札を押したとき。中の箱の ID を渡す。 */
  readonly onSelectTag?: (middleId: string) => void
  /** 選んだレイヤー。構造以外では、量を箱の地の濃淡で出す。渡さなければ今のまま。 */
  readonly layer?: MapLayer
  /** 前回の閲覧からの変更。変化のレイヤーの量と2行目が、差分があるあいだこちらに替わる。渡さなければ30日のまま。 */
  readonly sinceViewed?: MapSinceViewed
  /** 箱を押したとき。 */
  readonly onSelect: (box: MapViewBox) => void
}): ReactElement {
  const markerId = useId()
  const [hoveredId, setHoveredId] = useState<string>()
  const [focusedId, setFocusedId] = useState<string>()
  const selectedId = props.view.boxes.some((box) => box.id === props.selectedId)
    ? props.selectedId
    : undefined
  const pointedId = hoveredId ?? focusedId ?? selectedId
  const arrows = { normal: `${markerId}-arrow`, ng: `${markerId}-arrow-ng` }
  const middleTags = props.form === "report" ? props.middleTags : undefined
  const extraHeights = new Map(
    [...(middleTags ?? [])].map(([id, middle]) => [id, middleTagsExtraHeightOf(middle)]),
  )
  const geometry = mapGeometryOf(props.view, props.form, extraHeights)
  const lanes = geometry.lanes
  const focusFrame = geometry.focusFrame
  const tones = laneTonesOf(props.view.lanes ?? [])
  const miniTitle = props.form === "full" ? undefined : MINI_TITLES[props.form]
  const mini = miniTitle !== undefined
  const edgeShapes = edgeShapesOf(
    props.view,
    geometry.rects,
    props.form,
    props.layer ?? "structure",
    pointedId,
  )
  const sinceViewed = props.sinceViewed ?? NO_MAP_SINCE_VIEWED
  const shades = shadeStepsOf(props.view, props.layer ?? "structure", sinceViewed)
  const shaded = props.layer !== undefined && props.layer !== "structure"
  const sizeProps = mini
    ? {
        width: "100%",
        style: {
          aspectRatio: `${geometry.width} / ${geometry.height}`,
          maxWidth: `${String(geometry.width * maxScaleOf(geometry))}px`,
        },
      }
    : { width: geometry.width, height: geometry.height }
  return (
    <svg
      className={clsx(styles["diagram"], mini && styles["diagram-mini"])}
      viewBox={`0 0 ${String(geometry.width)} ${String(geometry.height)}`}
      role="group"
      aria-label="地図の図"
      data-testid="architecture-map-diagram"
      {...(shaded ? { "data-shaded": true } : {})}
      {...sizeProps}
    >
      <defs>
        <ArrowHead id={arrows.normal} size={mini ? 6 : 7} className={styles["arrow-head"]} />
        <ArrowHead id={arrows.ng} size={mini ? 6 : 7} className={styles["arrow-head-ng"]} />
      </defs>
      {lanes !== undefined &&
        lanes.rects
          .filter((lane) => !lane.solo)
          .map((lane) => (
            <LaneFrame
              key={lane.lane.id}
              lane={lane.lane}
              rect={lane}
              text={lane.lane.title}
              tone={tones.get(lane.lane.id) ?? EXTERNAL_TONE}
              heading={lanes.heading}
              mini={mini}
            />
          ))}
      {focusFrame !== undefined && (
        <LaneFrame
          focusFrame
          lane={focusFrame.lane}
          rect={focusFrame.rect}
          text={focusFrame.heading.text}
          tone={tones.get(focusFrame.lane.id) ?? EXTERNAL_TONE}
          heading={focusFrame.heading}
          mini={mini}
        />
      )}
      {edgeShapes.map((shape) => (
        <EdgeLine key={shape.key} shape={shape} arrows={arrows} />
      ))}
      {props.view.boxes.map((box) => {
        const rect = geometry.rects.get(box.id)
        const laneTitle = lanes?.titles.get(box.id) ?? geometry.boxTitles?.get(box.id)
        const tone = box.lane === undefined ? undefined : tones.get(box.lane)
        const outer = geometry.outerIds?.has(box.id) === true
        const shade = shades.get(box.id)
        return (
          rect !== undefined && (
            <BoxNode
              key={box.id}
              box={box}
              rect={rect}
              {...(miniTitle === undefined ? {} : { miniTitle })}
              {...(laneTitle === undefined ? {} : { laneTitle })}
              {...((laneTitle?.solo === true || outer) && tone !== undefined ? { tone } : {})}
              outer={outer}
              {...(shade === undefined ? {} : { shade })}
              {...(props.layer === undefined ? {} : { layer: props.layer })}
              sinceViewed={sinceViewed}
              selected={box.id === props.selectedId}
              lit={box.id === props.litId}
              {...(props.changes === undefined
                ? {}
                : { change: props.changes.get(box.id) ?? { added: 0, other: 0 } })}
              onSelect={props.onSelect}
              onPoint={(id) => {
                setHoveredId(id)
              }}
              onFocusBox={(id) => {
                setFocusedId(id)
              }}
            />
          )
        )
      })}
      {lanes !== undefined &&
        [...(middleTags ?? [])].map(([id, middle]) => {
          const rect = geometry.rects.get(id)
          return (
            rect !== undefined && (
              <MiddleTagList
                key={id}
                middle={middle}
                rect={rect}
                {...(props.selectedId === undefined ? {} : { selectedId: props.selectedId })}
                onSelect={(middleId) => props.onSelectTag?.(middleId)}
              />
            )
          )
        })}
      {edgeShapes.map(
        ({ key, frontLabel }) =>
          frontLabel !== undefined && (
            <LabelMark key={key} text={frontLabel.text} at={frontLabel.at} />
          ),
      )}
    </svg>
  )
}

function maxScaleOf(geometry: MapGeometry): number {
  if (geometry.lanes === undefined) {
    return MINI_MAX_SCALE
  }
  const largest = Math.max(...[...geometry.lanes.titles.values()].map((title) => title.fontSize))
  return LANE_MAX_FONT_PX / largest
}

function laneTonesOf(lanes: readonly MapViewLane[]): ReadonlyMap<string, string> {
  const runtime = lanes.filter((lane) => lane.kind === "runtime")
  const crosscut = lanes.filter((lane) => lane.kind === "crosscut")
  return new Map(
    lanes.map((lane) => {
      if (lane.kind === "runtime") {
        return [lane.id, RUNTIME_TONES[runtime.indexOf(lane) % RUNTIME_TONES.length] ?? ""]
      }
      if (lane.kind === "crosscut") {
        return [lane.id, CROSSCUT_TONES[crosscut.indexOf(lane) % CROSSCUT_TONES.length] ?? ""]
      }
      return [lane.id, EXTERNAL_TONE]
    }),
  )
}

function toneStyle(tone: string): CSSProperties {
  return { "--lane": `var(${tone})` }
}

/** 区画の枠と見出し。箱が2つ以上ある区画と外部の区画、フォーカスした図の子を囲む枠に使う。 */
function LaneFrame(props: {
  readonly lane: MapViewLane
  readonly rect: Pick<MapLaneRect, "x" | "y" | "width" | "height">
  readonly text: string
  readonly tone: string
  readonly heading: { readonly height: number; readonly fontSize: number }
  readonly mini: boolean
  readonly focusFrame?: boolean
}): ReactElement {
  const { lane, rect, heading } = props
  return (
    <g
      data-lane={lane.id}
      data-lane-kind={lane.kind}
      {...(props.focusFrame === true ? { "data-focus-frame": true } : {})}
      className={styles["lane"]}
      style={toneStyle(props.tone)}
    >
      <rect
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        rx={props.mini ? 6 : 10}
        className={styles["lane-frame"]}
      />
      <text
        x={rect.x + heading.fontSize * 0.7}
        y={rect.y + heading.height * 0.72}
        fontSize={heading.fontSize}
        className={styles["lane-heading"]}
      >
        {props.text}
      </text>
    </g>
  )
}

function ArrowHead(props: {
  readonly id: string
  readonly size: number
  readonly className?: string
}): ReactElement {
  return (
    <marker
      id={props.id}
      viewBox="0 0 8 8"
      refX="7"
      refY="4"
      markerWidth={props.size}
      markerHeight={props.size}
      orient="auto"
    >
      <path d="M0 0 L8 4 L0 8 z" className={props.className} />
    </marker>
  )
}

type EdgeShape = {
  readonly key: string
  readonly kind: EdgeKind
  /** 線のそばに描く字。手前に描く字は frontLabel に分ける。 */
  readonly label?: string
  readonly frontLabel?: {
    readonly text: string
    readonly at: { readonly x: number; readonly y: number }
  }
  readonly tone: EdgeTone
  readonly ends: ReturnType<typeof edgeEndsOf>
}

/** 広げた図では、レイヤーの問いに合わないエッジを薄い線だけにする。縮めた図は常に濃い。 */
function edgeShapesOf(
  view: MapView,
  rects: ReadonlyMap<string, MapBoxRect>,
  form: MapDiagramForm,
  layer: MapLayer,
  pointedId?: string,
): readonly EdgeShape[] {
  const mini = form !== "full"
  const toneOf = (from: string, to: string, kind: EdgeKind, hasReason: boolean): EdgeTone =>
    mini ? "strong" : edgeToneOf(layer, kind, hasReason, from === pointedId || to === pointedId)
  const labelOf = (label: string, tone: EdgeTone) => (mini || tone === "faint" ? {} : { label })
  const endsOf = (from: string, to: string) => {
    const start = rects.get(from)
    const end = rects.get(to)
    return start === undefined || end === undefined ? [] : [edgeEndsOf(start, end)]
  }
  const actual = view.edges.flatMap((edge) =>
    endsOf(edge.from, edge.to).map((ends): EdgeShape => {
      const kind: EdgeKind = edge.undeclared ? "undeclared" : "actual"
      const tone = toneOf(edge.from, edge.to, kind, false)
      return {
        key: `a:${edge.from}>${edge.to}`,
        kind,
        ...labelOf(String(edge.count), tone),
        tone,
        ends,
      }
    }),
  )
  const intended = view.intendedEdges.flatMap((edge) =>
    endsOf(edge.from, edge.to).map((ends): EdgeShape => {
      const tone = toneOf(edge.from, edge.to, "intended", edge.reason !== undefined)
      const from = rects.get(edge.from)
      const to = rects.get(edge.to)
      const front =
        !mini && labelInFront(layer, "intended") && edge.label !== undefined && edge.label !== ""
      return {
        key: `i:${edge.from}>${edge.to}:${edge.label ?? ""}:${edge.origin ?? ""}`,
        kind: "intended",
        ...(front ? {} : labelOf(edge.label ?? "", tone)),
        ...(front && from !== undefined && to !== undefined && edge.label !== undefined
          ? { frontLabel: { text: edge.label, at: labelPointOf(ends, from, to) } }
          : {}),
        tone,
        ends,
      }
    }),
  )
  const signs =
    layer === "sign" && !mini
      ? signEdgesOf(view, pointedId).flatMap((edge) =>
          endsOf(edge.from, edge.to).map((ends): EdgeShape => ({
            key: `s:${edge.kind}:${edge.from}>${edge.to}`,
            kind: edge.kind,
            ...(edge.label === undefined ? {} : { label: edge.label }),
            tone: "strong",
            ends,
          })),
        )
      : []
  return [...actual, ...intended, ...signs].toSorted(
    (a, b) => Number(b.tone === "faint") - Number(a.tone === "faint"),
  )
}

function EdgeLine(props: {
  readonly shape: EdgeShape
  readonly arrows: { readonly normal: string; readonly ng: string }
}): ReactElement {
  const { ends, kind, label, tone } = props.shape
  const bad = kind === "undeclared"
  return (
    <g data-edge={kind} data-edge-tone={tone}>
      <line
        x1={ends.x1}
        y1={ends.y1}
        x2={ends.x2}
        y2={ends.y2}
        className={clsx(
          styles["edge"],
          kind === "intended" && styles["edge-intended"],
          kind === "cycle" && styles["edge-cycle"],
          kind === "coupling" && styles["edge-coupling"],
          bad && styles["edge-ng"],
          tone === "faint" && styles["edge-faint"],
        )}
        markerEnd={`url(#${bad ? props.arrows.ng : props.arrows.normal})`}
      />
      {label !== undefined && label !== "" && (
        <text
          x={(ends.x1 + ends.x2) / 2}
          y={(ends.y1 + ends.y2) / 2 - 4}
          textAnchor="middle"
          className={clsx(styles["edge-label"], bad && styles["edge-label-ng"])}
        >
          {label}
        </text>
      )}
    </g>
  )
}

function BoxNode(props: {
  readonly box: MapViewBox
  readonly rect: MapBoxRect
  /** 縮めた図の箱の名前。渡さなければ広げた図の箱で描く。 */
  readonly miniTitle?: MiniTitle
  /** 区画の組み方で描く箱の名前。渡すと、2行に折った名前をその座標に描く。 */
  readonly laneTitle?: MapBoxTitle
  /** 区画そのものが箱になった箱か、フォーカスした図の外の箱の、区画の色のトークン。 */
  readonly tone?: string
  /** フォーカスした図の枠の外の右に並ぶ箱。 */
  readonly outer: boolean
  /** 選んだレイヤーの量の段。レイヤーを渡さない図と構造では無い。 */
  readonly shade?: ShadeStep
  /** 選んだレイヤー。理由と変化では、箱の2行目をレイヤーの値にする。 */
  readonly layer?: MapLayer
  readonly sinceViewed: MapSinceViewed
  readonly selected: boolean
  readonly lit: boolean
  readonly change?: BoxChangeCount
  readonly onSelect: (box: MapViewBox) => void
  /** ポインターが入る・出るとき。出るときは id が無い。 */
  readonly onPoint: (id?: string) => void
  /** フォーカスが入る・出るとき。出るときは id が無い。 */
  readonly onFocusBox: (id?: string) => void
}): ReactElement {
  const { box, rect, miniTitle, laneTitle, change } = props
  const mini = miniTitle !== undefined
  const titleY = laneTitle?.baselines[0] ?? rect.y + rect.height / 2 + 3
  const changeKind =
    change === undefined || change.added + change.other === 0
      ? undefined
      : change.other === 0
        ? "added"
        : "modified"
  const clipId = `${useId()}-clip`
  const layerRows = layerRowsOf(box, props.layer ?? "structure", props.sinceViewed)
  const select = () => {
    props.onSelect(box)
  }
  const onKeyDown = (event: KeyboardEvent<SVGGElement>) => {
    if (isActivationKey(event.key)) {
      event.preventDefault()
      select()
    }
  }
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={box.title}
      aria-pressed={props.selected}
      data-box={box.id}
      data-selected={props.selected}
      data-lit={props.lit}
      data-problem={box.problems.length > 0}
      data-external={box.external}
      data-lane-box={laneTitle?.solo === true}
      {...(props.outer ? { "data-lane-outer": true } : {})}
      {...(props.shade === undefined ? {} : { "data-shade": props.shade })}
      {...(change === undefined ? {} : { "data-change": changeKind ?? "none" })}
      {...(props.tone === undefined ? {} : { style: toneStyle(props.tone) })}
      className={styles["box"]}
      onClick={select}
      onKeyDown={onKeyDown}
      onPointerEnter={() => {
        props.onPoint(box.id)
      }}
      onPointerLeave={() => {
        props.onPoint(undefined)
      }}
      onFocus={() => {
        props.onFocusBox(box.id)
      }}
      onBlur={() => {
        props.onFocusBox(undefined)
      }}
      // 地の部分のドラッグ（移動）へ押下を渡さない
      onPointerDown={(event) => {
        event.stopPropagation()
      }}
    >
      <clipPath id={clipId}>
        <rect
          x={rect.x}
          y={rect.y}
          width={rect.width - (laneTitle === undefined ? 12 : 0)}
          height={rect.height}
        />
      </clipPath>
      <rect
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        rx={laneTitle?.solo === true ? (mini ? 6 : 10) : mini ? 3 : 8}
        className={styles["box-body"]}
      />
      {laneTitle === undefined && miniTitle !== undefined && (
        <text
          x={rect.x + 4}
          y={titleY}
          className={styles["box-title"]}
          fontSize={miniTitle.fontSize}
          clipPath={`url(#${clipId})`}
        >
          {clippedTitle(box.title, miniTitle.limit)}
        </text>
      )}
      {laneTitle !== undefined && (
        <text
          className={styles["box-title"]}
          fontSize={laneTitle.fontSize}
          clipPath={`url(#${clipId})`}
        >
          {laneTitle.lines.map((line, index) => (
            <tspan key={`${String(index)}:${line}`} x={laneTitle.x} y={laneTitle.baselines[index]}>
              {line}
            </tspan>
          ))}
        </text>
      )}
      {change !== undefined && changeKind !== undefined && (
        <text
          x={rect.x + rect.width - 4}
          y={titleY}
          textAnchor="end"
          className={styles["box-change"]}
          fontSize={laneTitle?.fontSize ?? miniTitle?.fontSize}
        >
          {changeKind === "added"
            ? `+${String(change.added)}`
            : String(change.added + change.other)}
        </text>
      )}
      {laneTitle !== undefined && layerRows.length > 0 && (
        <LayerRows
          rows={layerRows}
          baselines={laneTitle.rowBaselines}
          x={laneTitle.x}
          fontSize={laneTitle.summary?.fontSize ?? laneTitle.fontSize}
          clipId={clipId}
        />
      )}
      {laneTitle?.summary !== undefined && layerRows.length === 0 && (
        <text
          fontSize={laneTitle.summary.fontSize}
          clipPath={`url(#${clipId})`}
          className={styles["box-summary"]}
        >
          {laneTitle.summary.lines.map((line, index) => (
            <tspan
              key={`${String(index)}:${line}`}
              x={laneTitle.x}
              y={laneTitle.summary?.baselines[index]}
            >
              {line}
            </tspan>
          ))}
        </text>
      )}
      {!mini && box.hasChildren && (
        <text
          x={rect.x + rect.width - 14}
          y={titleY}
          textAnchor="end"
          className={styles["box-dive"]}
        >
          ›
        </text>
      )}
    </g>
  )
}

// 「…」も上限の字数に数える。
function clippedTitle(title: string, limit: number): string {
  return clipText(title, limit).omittedLength === 0 ? title : clipWithEllipsis(title, limit - 1)
}
