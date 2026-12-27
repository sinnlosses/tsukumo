// `Timeline`（時刻の軸に載せた帯・出来事）を Markdown に戻さず直接描く。位置は型のある % の数から style を作る。

import clsx from "clsx"
import { type ReactElement, useState } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { plainInline } from "../../../../shared/report/report-inline-markdown.ts"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import {
  type TimelineArrowLayout,
  type TimelineLayout,
  type TimelineRowLayout,
  TIMELINE_DEFAULT_AXIS_PX,
  type TimelineTrackLayout,
  timelineLayoutOf,
} from "../../../domain/report/timeline-layout.ts"
import { useResizeObservedRef } from "../../../hooks/use-observed-ref.ts"
import { figureClassName } from "../markdown.tsx"
import { FigureLegend, type FigureLegendEntry } from "../renderer/figure-legend-row.tsx"
import { PhrasedText } from "../renderer/phrased-text.tsx"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

const LEVEL_HEIGHT_EM = 1.3

export function TimelineLeaf(props: {
  readonly part: A2uiReportPart<"Timeline">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  const [axisPx, setAxisPx] = useState(TIMELINE_DEFAULT_AXIS_PX)
  const eventsRef = useResizeObservedRef<HTMLDivElement>(
    (element) => {
      if (element.clientWidth > 0) setAxisPx(element.clientWidth)
    },
    () => undefined,
  )
  const layout = timelineLayoutOf({ ...part, kind: "timeline" }, axisPx)
  const deepestLevel = Math.max(0, ...layout.events.map((event) => event.level))
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div
        className={figureClassName("timeline")}
        style={{
          "--timeline-name-lines-wide": String(layout.nameLines.wide),
          "--timeline-name-lines-stacked": String(layout.nameLines.stacked),
        }}
      >
        <div className={figureClassName("timeline-axis")}>
          {layout.axis.map((tick, index) => (
            <span
              key={`${String(index)}:${tick.label}`}
              className={figureClassName("timeline-tick")}
              style={{ width: percent(tick.width) }}
            >
              {plainInline(tick.label)}
            </span>
          ))}
        </div>
        <div
          className={figureClassName("timeline-body")}
          style={
            deepestLevel > 0
              ? {
                  paddingBlockStart: `calc(var(--space-lg) + ${String(deepestLevel * LEVEL_HEIGHT_EM)}em)`,
                }
              : undefined
          }
        >
          {layout.lanes.map(({ lane, rows }) => (
            <LaneView key={lane} lane={lane} rows={rows} />
          ))}
          {/* 出来事が無くても置く。この層の幅が軸の幅の実測になり、目盛りの間引きに使う。 */}
          <div ref={eventsRef} className={figureClassName("timeline-events")}>
            {layout.events.map((event, index) => (
              <span
                key={`${String(index)}:${event.label}`}
                className={figureClassName("timeline-event")}
                title={plainInline(event.title)}
                style={{
                  marginLeft: percent(event.marginLeft),
                  insetBlockStart: `${String(event.level * LEVEL_HEIGHT_EM)}em`,
                }}
              >
                <span
                  className={clsx(
                    figureClassName("timeline-event-label"),
                    event.side === "end" && figureClassName("timeline-event-label-end"),
                  )}
                  style={
                    event.maxWidthPx === undefined
                      ? undefined
                      : { maxInlineSize: `${String(event.maxWidthPx)}px` }
                  }
                >
                  <time className={figureClassName("timeline-event-time")}>
                    <PhrasedText text={plainInline(event.time)} />
                  </time>{" "}
                  <PhrasedText text={plainInline(event.label)} />
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <FigureLegend entries={timelineLegendEntriesOf(layout)} />
    </FoldedLeafFrame>
  )
}

function timelineLegendEntriesOf(layout: TimelineLayout): readonly FigureLegendEntry[] {
  return layout.legend.map(({ swatch, label }) => ({
    key: `timeline:${swatch}:${label}`,
    mark: (
      <span
        className={clsx(
          figureClassName("timeline-legend-swatch"),
          figureClassName(`timeline-legend-swatch-${swatch}`),
        )}
        aria-hidden="true"
      />
    ),
    label,
  }))
}

function LaneView(props: {
  readonly lane: string
  readonly rows: readonly TimelineRowLayout[]
}): ReactElement {
  return (
    <>
      {props.lane !== "" && (
        <div className={figureClassName("timeline-lane")}>
          <span className={figureClassName("timeline-name-text")}>
            <PhrasedText text={plainInline(props.lane)} />
          </span>
        </div>
      )}
      {props.rows.map((row, index) => (
        <div
          key={`${String(index)}:${row.name}`}
          className={figureClassName("timeline-row")}
          data-unlaned={props.lane === "" ? "" : undefined}
        >
          <span
            className={clsx(
              figureClassName("timeline-name"),
              row.emphasized && figureClassName("timeline-name-emphasis"),
            )}
            title={plainInline(row.name)}
          >
            <span className={figureClassName("timeline-name-text")}>
              <PhrasedText text={plainInline(row.name)} />
            </span>
          </span>
          <span className={figureClassName("timeline-track")}>
            <TrackView track={row.track} />
            {row.arrows.map((arrow) => (
              <ArrowView key={String(arrow.rowSpan)} arrow={arrow} />
            ))}
          </span>
          {row.track.kind === "bar" &&
            row.track.uncertain.kind === "shown" &&
            row.track.uncertain.label !== "" && (
              <span
                className={figureClassName("timeline-uncertain-label")}
                style={{ marginInlineStart: alongAxis(uncertainLeftOf(row.track)) }}
              >
                <PhrasedText text={plainInline(row.track.uncertain.label)} />
              </span>
            )}
        </div>
      ))}
    </>
  )
}

/** 矢じりの幅（px）。線は矢じりの後ろで止める。 */
const ARROW_HEAD_PX = 8

/**
 * 待たれる行の終わりから、この行の帯の開始へ入る矢印。帯の段の縦の中心どうしを結ぶ。
 * 線は 0〜100 の箱に引いて伸ばし、矢じりは伸ばさない別の svg に描く。
 */
function ArrowView(props: { readonly arrow: TimelineArrowLayout }): ReactElement {
  const { from, to, rowSpan, laneSpan, labelSpan } = props.arrow
  const forward = from < to
  const rise = `(${String(rowSpan)} * var(--timeline-row-height) + ${String(laneSpan)} * var(--timeline-lane-height) + ${String(labelSpan)} * var(--timeline-label-height))`
  const [sourceX, targetX] = forward ? [0, 100] : [100, 0]
  const [sourceY, targetY] = rowSpan > 0 ? [0, 100] : [100, 0]
  const curve = forward
    ? `C50,${String(sourceY)} 50,${String(targetY)}`
    : `C${String(sourceX)},50 ${String(targetX)},50`
  const halfHead = ARROW_HEAD_PX / 2
  return (
    <>
      <svg
        className={figureClassName("timeline-arrow")}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          insetInlineStart: forward
            ? alongAxis(from)
            : `calc(${alongAxis(to)} - ${String(halfHead)}px)`,
          inlineSize: forward
            ? `max(0px, calc(${alongAxis(to - from)} - ${String(ARROW_HEAD_PX)}px))`
            : `calc(${alongAxis(from - to)} + ${String(halfHead)}px)`,
          insetBlockStart: `calc(50% - max(0px, ${rise}))`,
          blockSize: `max(${rise}, -1 * ${rise})`,
        }}
      >
        <path
          d={`M${String(sourceX)},${String(sourceY)} ${curve} ${String(targetX)},${String(targetY)}`}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <svg
        className={figureClassName("timeline-arrow-head")}
        viewBox={`0 0 ${String(ARROW_HEAD_PX)} ${String(ARROW_HEAD_PX)}`}
        aria-hidden="true"
        style={{
          insetInlineStart: `calc(${alongAxis(to)} - ${String(ARROW_HEAD_PX)}px)`,
          insetBlockStart: `calc(50% - ${String(halfHead)}px)`,
        }}
      >
        <path
          d={`M0,0 L${String(ARROW_HEAD_PX)},${String(halfHead)} L0,${String(ARROW_HEAD_PX)} Z`}
        />
      </svg>
    </>
  )
}

/** 止まりうる区間の左端（軸の %）。 */
function uncertainLeftOf(track: Extract<TimelineTrackLayout, { readonly kind: "bar" }>): number {
  return track.extras.reduce((sum, width) => sum + width, track.marginLeft + track.width)
}

/** 軸の % を、行の右の余白を除いた幅に対する長さにする。 */
function alongAxis(value: number): string {
  return `calc((100% - var(--timeline-end-gutter)) * ${String(value)} / 100)`
}

function TrackView(props: { readonly track: TimelineTrackLayout }): ReactElement {
  const { track } = props
  const paint = track.paint === "plain" ? undefined : figureClassName(`timeline-bar-${track.paint}`)
  if (track.kind === "point") {
    return (
      <span
        className={clsx(figureClassName("timeline-point"), paint)}
        title={plainInline(track.title)}
        style={{ marginLeft: percent(track.marginLeft) }}
      />
    )
  }
  return (
    <>
      <span
        className={clsx(figureClassName("timeline-bar"), paint)}
        title={plainInline(track.title)}
        style={{ marginLeft: percent(track.marginLeft), width: percent(track.width) }}
      />
      {track.extras.map((width, index) => (
        <span
          key={`${String(index)}:${String(width)}`}
          className={figureClassName("timeline-extra")}
          style={{ width: percent(width) }}
        />
      ))}
      {track.uncertain.kind === "shown" && (
        <span
          className={figureClassName("timeline-uncertain")}
          style={{ width: percent(track.uncertain.width) }}
        />
      )}
      {track.wait.kind === "shown" && (
        <span
          className={figureClassName("timeline-wait")}
          title={`待ち ${plainInline(track.wait.label)}`}
          style={{ width: percent(track.wait.width) }}
        />
      )}
      <span className={figureClassName("timeline-duration")}>
        {track.wait.kind === "shown" && `待ち ${plainInline(track.wait.label)}・`}
        {plainInline(track.duration)}
      </span>
    </>
  )
}

function percent(value: number): string {
  return `${String(value)}%`
}
