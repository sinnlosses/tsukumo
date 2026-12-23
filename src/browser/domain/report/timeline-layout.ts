// `timeline` の塊の本体（時刻の軸・行ごとの帯・延びた分・出来事・凡例）を、位置を % にした値に組む。

import { keys, sumBy, unique } from "remeda"

import type { ReportTimeline } from "../../../shared/report/timeline-block.ts"
import {
  readTimeline,
  type TimelineRowReading,
  type TimelineScale,
  timelineDurationLabel,
  timelineInstantLabel,
  timelineTicks,
} from "../../../shared/report/timeline-scale.ts"

/** 時間の図の部品が付ける class の名前。描く側はこの名前に見た目を当てる。 */
export const TIMELINE_MARK_NAMES = [
  "timeline",
  "timeline-axis",
  "timeline-tick",
  "timeline-body",
  "timeline-lane",
  "timeline-row",
  "timeline-name",
  "timeline-track",
  "timeline-bar",
  "timeline-bar-emphasis",
  "timeline-bar-ok",
  "timeline-bar-warn",
  "timeline-bar-ng",
  "timeline-extra",
  "timeline-uncertain",
  "timeline-uncertain-label",
  "timeline-duration",
  "timeline-wait",
  "timeline-arrow",
  "timeline-arrow-head",
  "timeline-point",
  "timeline-events",
  "timeline-event",
  "timeline-event-label",
  "timeline-event-label-end",
  "timeline-event-time",
  "timeline-legend",
  "timeline-legend-item",
  "timeline-legend-swatch",
  "timeline-legend-swatch-emphasis",
  "timeline-legend-swatch-plain",
  "timeline-legend-swatch-ok",
  "timeline-legend-swatch-warn",
  "timeline-legend-swatch-ng",
  "timeline-legend-swatch-extra",
  "timeline-legend-swatch-uncertain",
  "timeline-legend-swatch-wait",
  "timeline-legend-swatch-point",
  "timeline-legend-swatch-event",
] as const

type TimelineTone = Exclude<Row["tone"], "none">

export type TimelinePaint = "plain" | "emphasis" | TimelineTone

/** 行の軌跡。位置と幅は軸に対する % の数。 */
export type TimelineTrackLayout =
  | {
      readonly kind: "point"
      readonly title: string
      readonly paint: TimelinePaint
      readonly marginLeft: number
    }
  | {
      readonly kind: "bar"
      readonly title: string
      readonly paint: TimelinePaint
      readonly marginLeft: number
      readonly width: number
      /** 延びた分の幅（%）の並び。 */
      readonly extras: readonly number[]
      readonly uncertain: TimelineUncertainLayout
      /** 始まりから帯の終わり（延びた分があればその最後）までの長さの字。 */
      readonly duration: string
      readonly wait: TimelineWaitLayout
    }

/** 帯の終わりから、この行を `after` で待つ行の最も早い始まりまでの待ち。`width` は %、`label` は長さの字。 */
export type TimelineWaitLayout =
  | { readonly kind: "none" }
  | { readonly kind: "shown"; readonly width: number; readonly label: string }

/** 延びた分の後ろに続く止まりうる区間。`width` は %。 */
export type TimelineUncertainLayout =
  | { readonly kind: "none" }
  | { readonly kind: "shown"; readonly width: number; readonly label: string }

/**
 * 待たれる行の終わりから、この行の開始へ入る矢印。`from`・`to` は軸の %。
 * 縦は待たれる行がこの行より何段上か（下なら負）を、間に挟まる行・レーンの見出し・区間の一言の数で言う。
 */
export type TimelineArrowLayout = {
  readonly from: number
  readonly to: number
  readonly rowSpan: number
  readonly laneSpan: number
  readonly labelSpan: number
}

export type TimelineRowLayout = {
  readonly name: string
  readonly track: TimelineTrackLayout
  readonly arrows: readonly TimelineArrowLayout[]
}

/** `lane` が空の群は見出しを持たない。 */
export type TimelineLaneLayout = {
  readonly lane: string
  readonly rows: readonly TimelineRowLayout[]
}

export type TimelineLegendSwatch =
  | TimelinePaint
  | "extra"
  | "uncertain"
  | "wait"
  | "point"
  | "event"

export type TimelineLayout = {
  /** 目盛りの字と、次の目盛りまでの幅（%）。最後の目盛りは 0。 */
  readonly axis: readonly {
    readonly label: string
    readonly width: number
    readonly showsYear: boolean
  }[]
  readonly lanes: readonly TimelineLaneLayout[]
  readonly events: readonly {
    /** ラベルの前に添える時刻の字（目盛りと同じ尺度の書き方）。 */
    readonly time: string
    readonly label: string
    readonly title: string
    readonly marginLeft: number
    /** ラベルを置く段（0 が最上段）。前の出来事のラベルと重なるものは次の段へ送る。 */
    readonly level: number
    /** ラベルを線の右（`start`）と左（`end`）のどちらへ伸ばすか。 */
    readonly side: "start" | "end"
    /** 軸に収まらないラベルを切る幅（px）。収まるなら無い。 */
    readonly maxWidthPx?: number
  }[]
  readonly legend: readonly { readonly swatch: TimelineLegendSwatch; readonly label: string }[]
}

/**
 * 塊の軸・行・出来事・凡例を、位置を % の数にした値にする。
 * 読めない・前後の逆な時刻の行は帯にせず飛ばす（入口が差し戻すので、ここでは投げない）。
 */
export function timelineLayoutOf(
  block: ReportTimeline,
  axisPx: number = TIMELINE_DEFAULT_AXIS_PX,
): TimelineLayout {
  const reading = readTimeline(block)
  const drawn = block.rows.flatMap((row, index) => {
    const values = reading.rows[index]
    const shape = values === undefined ? undefined : rowShapeOf(row.end, values)
    return shape === undefined ? [] : [{ row, shape, index }]
  })
  const events = block.events.flatMap((event, index) => {
    const at = reading.events[index]
    return at === undefined ? [] : [{ event, at }]
  })
  const minutes = [
    ...drawn.flatMap(({ shape }) =>
      shape.kind === "point" ? [shape.start] : [shape.start, ...shape.ends, lastAtOf(shape)],
    ),
    ...events.map(({ at }) => at),
  ]
  const range = minutes.length === 0 ? [0] : minutes
  const rangeBounds = {
    min: Math.min(...range),
    max: Math.max(...range),
    dateOnly: reading.dateOnly,
  }
  const { interval, ticks } = timelineTicks(
    rangeBounds.min,
    rangeBounds.max,
    reading.scale,
    reading.dateOnly,
  )
  const from = ticks[0]?.at ?? 0
  const width = (ticks.at(-1)?.at ?? from) - from
  const share = (minutesWide: number): number =>
    width > 0 ? Math.round((minutesWide / width) * 10_000) / 100 : 0
  const percent = (at: number): number => share(at - from)
  const emphasis = new Set(block.emphasis)

  const laneNames = unique(["", ...drawn.map(({ row }) => row.lane)])
  const ordered = laneNames.flatMap((lane) => drawn.filter(({ row }) => row.lane === lane))
  const arrowsOf = arrowLayoutOf(block, ordered, percent)
  const waitOf = waitLayoutOf(block, ordered, percent, reading.scale)
  const rowLayout = (item: DrawnRow, position: number): TimelineRowLayout => {
    const { row, shape } = item
    const paint = paintOf(row, emphasis)
    return {
      name: row.name,
      track:
        shape.kind === "point"
          ? {
              kind: "point",
              title: written(row.start),
              paint,
              marginLeft: percent(shape.start),
            }
          : barLayout(row, shape, paint, percent, {
              scale: reading.scale,
              wait: waitOf(position),
            }),
      arrows: arrowsOf(position),
    }
  }
  const rowLayouts = ordered.map((item, position) => ({
    lane: item.row.lane,
    ...rowLayout(item, position),
  }))
  const lanes = laneNames.flatMap((lane): readonly TimelineLaneLayout[] => {
    const rows = rowLayouts.flatMap(({ lane: rowLane, ...layout }) =>
      rowLane === lane ? [layout] : [],
    )
    return rows.length === 0 ? [] : [{ lane, rows }]
  })
  return {
    axis: ticks.map((tick, index) => ({
      label: tick.label,
      showsYear: tick.showsYear,
      width: index === ticks.length - 1 ? 0 : share(interval),
    })),
    lanes,
    events: eventsOf(
      events.map(({ event, at }) => ({
        time: timelineInstantLabel(at, reading.scale, rangeBounds),
        label: event.label,
        title: `${written(event.at)} ${event.label}`,
        marginLeft: percent(at),
      })),
      axisPx,
    ),
    legend: legendOf(
      drawn,
      new Set(rowLayouts.map(({ track }) => track.paint)),
      events.length > 0,
      rowLayouts.some(({ track }) => track.kind === "bar" && track.wait.kind === "shown"),
    ),
  }
}

/** 軸の幅を測れていないあいだの見積もり（px）。 */
export const TIMELINE_DEFAULT_AXIS_PX = 700
/** 出来事のラベルの字の大きさ（`--font-label`）の見積もり（px）。 */
const LABEL_FONT_PX = 14
/** 半角 1 字が全角 1 字に対して占める割合の見積もり。 */
const HALF_WIDTH_RATIO = 0.55
/** 線とラベルのあいだの空き（CSS の 0.25em）の px。 */
const LABEL_OFFSET_PX = LABEL_FONT_PX / 4
/** ラベルの端と次のラベルの端のあいだに空ける px。 */
const LABEL_GAP_PX = 7
/** 先頭から順に空きを探す段の数。全部埋まったら、重ねずに下へ段を足す。 */
const TIMELINE_EVENT_REUSED_LEVELS = 4

function labelWidthPx(label: string): number {
  const em = sumBy([...label], (char) => (char.charCodeAt(0) < 0x100 ? HALF_WIDTH_RATIO : 1))
  return em * LABEL_FONT_PX
}

type LabelSpan = { readonly left: number; readonly right: number }

/**
 * 出来事のラベルの置き場と段。ラベルは線の右へ伸ばし、軸の右端を越えるなら線の左へ伸ばす。
 * どちらにも収まらないときは広い側で、器の幅に切って省略記号を付ける（`maxWidthPx`）。
 */
function eventsOf(
  events: readonly {
    readonly time: string
    readonly label: string
    readonly title: string
    readonly marginLeft: number
  }[],
  axisPx: number,
): TimelineLayout["events"] {
  const order = events
    .map((_, index) => index)
    .toSorted((a, b) => (events[a]?.marginLeft ?? 0) - (events[b]?.marginLeft ?? 0))
  const spansByLevel: LabelSpan[][] = []
  const placed = new Map<number, { level: number; side: "start" | "end"; maxWidthPx?: number }>()
  for (const index of order) {
    const event = events[index]
    if (event === undefined) continue
    const lineAt = (event.marginLeft / 100) * axisPx
    const full = labelWidthPx(`${event.time} ${event.label}`)
    const roomAfter = Math.max(0, axisPx - lineAt - LABEL_OFFSET_PX)
    const roomBefore = Math.max(0, lineAt - LABEL_OFFSET_PX)
    const side = full <= roomAfter || roomAfter >= roomBefore ? "start" : "end"
    const room = side === "start" ? roomAfter : roomBefore
    const width = Math.min(full, room)
    const span: LabelSpan =
      side === "start"
        ? { left: lineAt, right: lineAt + LABEL_OFFSET_PX + width }
        : { left: lineAt - LABEL_OFFSET_PX - width, right: lineAt }
    const free = spansByLevel.findIndex(
      (spans, level) =>
        level < TIMELINE_EVENT_REUSED_LEVELS &&
        spans.every(
          (other) =>
            span.left >= other.right + LABEL_GAP_PX || span.right + LABEL_GAP_PX <= other.left,
        ),
    )
    const level = free === -1 ? spansByLevel.length : free
    spansByLevel[level] = [...(spansByLevel[level] ?? []), span]
    placed.set(index, { level, side, ...(width < full ? { maxWidthPx: Math.floor(width) } : {}) })
  }
  return events.map((event, index) => ({
    ...event,
    level: 0,
    side: "start",
    ...placed.get(index),
  }))
}

type RowShape =
  | { readonly kind: "point"; readonly start: number }
  | {
      readonly kind: "bar"
      readonly start: number
      /** 帯の終わりと、延びた分の区切りの並び。延びた分が読めなければ帯の終わりだけ。 */
      readonly ends: readonly [number, ...number[]]
      /** 止まりうる区間の終わり。読めない・延びた分の最後より後でなければ `none`。 */
      readonly uncertain:
        | { readonly kind: "none" }
        | { readonly kind: "until"; readonly at: number }
    }

type Row = ReportTimeline["rows"][number]

type DrawnRow = { readonly row: Row; readonly shape: RowShape; readonly index: number }

function rowShapeOf(writtenEnd: string | number, values: TimelineRowReading): RowShape | undefined {
  const { start, end, extra, uncertain } = values
  if (start === undefined) return undefined
  if (written(writtenEnd) === "") return { kind: "point", start }
  if (end === undefined || end < start) return undefined
  const extraEnds = extra.filter((value) => value !== undefined)
  const ascending =
    extraEnds.length === extra.length &&
    extraEnds.every((value, index) => value > (index === 0 ? end : (extraEnds[index - 1] ?? end)))
  const ends: readonly [number, ...number[]] = ascending ? [end, ...extraEnds] : [end]
  const lastEnd = ends.at(-1) ?? end
  return {
    kind: "bar",
    start,
    ends,
    uncertain:
      uncertain !== undefined && uncertain > lastEnd
        ? { kind: "until", at: uncertain }
        : { kind: "none" },
  }
}

/** 行の図形の右端（止まりうる区間があればその終わり）。 */
function lastAtOf(shape: RowShape): number {
  if (shape.kind === "point") return shape.start
  return shape.uncertain.kind === "until" ? shape.uncertain.at : (shape.ends.at(-1) ?? shape.start)
}

function paintOf(row: Row, emphasis: ReadonlySet<string>): TimelinePaint {
  if (row.tone !== "none") return row.tone
  return emphasis.has(row.name) ? "emphasis" : "plain"
}

function barLayout(
  row: Row,
  shape: Extract<RowShape, { readonly kind: "bar" }>,
  paint: TimelinePaint,
  percent: (at: number) => number,
  { scale, wait }: { readonly scale: TimelineScale; readonly wait: TimelineWaitLayout },
): TimelineTrackLayout {
  const [end, ...extraEnds] = shape.ends
  const lastEnd = extraEnds.at(-1) ?? end
  const extraText =
    extraEnds.length === 0 ? "" : `（延び ${row.extra.map((value) => written(value)).join("・")}）`
  const uncertainText =
    shape.uncertain.kind === "none" ? "" : `（止まりうる 〜${written(row.uncertain.until)}）`
  return {
    kind: "bar",
    title: `${written(row.start)}–${written(row.end)}${extraText}${uncertainText}`,
    paint,
    marginLeft: percent(shape.start),
    width: percent(end) - percent(shape.start),
    extras: extraEnds.map((at, index) => {
      const previous = index === 0 ? end : (extraEnds[index - 1] ?? end)
      return percent(at) - percent(previous)
    }),
    uncertain:
      shape.uncertain.kind === "none"
        ? { kind: "none" }
        : {
            kind: "shown",
            width: percent(shape.uncertain.at) - percent(lastEnd),
            label: uncertainLabelOf(row, shape),
          },
    duration: timelineDurationLabel(lastEnd - shape.start, scale),
    wait,
  }
}

/** 描く順の位置ごとに、その行の待ちを返す関数。待つ行が無い・一点の行・止まりうる区間のある行は `none`。 */
function waitLayoutOf(
  block: ReportTimeline,
  ordered: readonly DrawnRow[],
  percent: (at: number) => number,
  scale: TimelineScale,
): (position: number) => TimelineWaitLayout {
  return (position) => {
    const item = ordered[position]
    if (
      item === undefined ||
      item.shape.kind === "point" ||
      item.shape.uncertain.kind === "until"
    ) {
      return { kind: "none" }
    }
    const { name } = item.row
    if (block.rows.filter((row) => row.name === name).length !== 1) return { kind: "none" }
    const lastEnd = item.shape.ends.at(-1) ?? item.shape.start
    const starts = ordered.flatMap((other) =>
      other.row.after.includes(name) ? [other.shape.start] : [],
    )
    const earliest = Math.min(...starts)
    if (starts.length === 0 || earliest <= lastEnd) return { kind: "none" }
    return {
      kind: "shown",
      width: percent(earliest) - percent(lastEnd),
      label: timelineDurationLabel(earliest - lastEnd, scale),
    }
  }
}

/** 棒の下に置く一言。止まりうる区間を描かない行は空。 */
function uncertainLabelOf(row: Row, shape: RowShape): string {
  return shape.kind === "bar" && shape.uncertain.kind === "until" ? row.uncertain.label.trim() : ""
}

/** 描く順の位置ごとに、その行へ入る矢印を返す関数。名前が1つの行に決まらない `after` と描かない行は飛ばす。 */
function arrowLayoutOf(
  block: ReportTimeline,
  ordered: readonly DrawnRow[],
  percent: (at: number) => number,
): (position: number) => readonly TimelineArrowLayout[] {
  const positionOfIndex = new Map(ordered.map(({ index }, position) => [index, position]))
  const labeled = ordered.map(({ row, shape }) => uncertainLabelOf(row, shape) !== "")
  const opensLane = ordered.map(
    ({ row }, position) => row.lane !== "" && ordered[position - 1]?.row.lane !== row.lane,
  )
  return (position) => {
    const target = ordered[position]
    if (target === undefined) return []
    return unique(target.row.after).flatMap((name): readonly TimelineArrowLayout[] => {
      const found = block.rows.flatMap((row, index) => (row.name === name ? [index] : []))
      const [sourceIndex] = found
      const source = found.length === 1 ? positionOfIndex.get(sourceIndex ?? -1) : undefined
      const sourceRow = source === undefined ? undefined : ordered[source]
      if (source === undefined || sourceRow === undefined || source === position) return []
      const [low, high] = source < position ? [source, position] : [position, source]
      // 0 - 0 は +0。-count と書くと -0 が style の字に出る
      const signed = (count: number): number => (source < position ? count : 0 - count)
      return [
        {
          from: percent(lastAtOf(sourceRow.shape)),
          to: percent(target.shape.start),
          rowSpan: signed(high - low),
          laneSpan: signed(countIn(opensLane, low + 1, high + 1)),
          labelSpan: signed(countIn(labeled, low, high)),
        },
      ]
    })
  }
}

function countIn(flags: readonly boolean[], from: number, to: number): number {
  return flags.slice(from, to).filter(Boolean).length
}

const TIMELINE_TONE_LABELS = {
  ok: "正常",
  warn: "注意",
  ng: "異常",
} as const satisfies Record<TimelineTone, string>

function legendOf(
  drawn: readonly DrawnRow[],
  paints: ReadonlySet<TimelinePaint>,
  hasEvents: boolean,
  hasWait: boolean,
): TimelineLayout["legend"] {
  const emphasized = paints.has("emphasis")
  const items: readonly {
    readonly swatch: TimelineLegendSwatch
    readonly label: string
    readonly shown: boolean
  }[] = [
    { swatch: "emphasis", label: "注目", shown: emphasized },
    { swatch: "plain", label: "ほか", shown: emphasized },
    ...keys(TIMELINE_TONE_LABELS).map((tone) => ({
      swatch: tone,
      label: TIMELINE_TONE_LABELS[tone],
      shown: paints.has(tone),
    })),
    {
      swatch: "extra",
      label: "延びた分",
      shown: drawn.some(({ shape }) => shape.kind === "bar" && shape.ends.length > 1),
    },
    {
      swatch: "uncertain",
      label: "止まりうる分",
      shown: drawn.some(({ shape }) => shape.kind === "bar" && shape.uncertain.kind === "until"),
    },
    {
      swatch: "wait",
      label: "待ち",
      shown: hasWait,
    },
    { swatch: "point", label: "一点", shown: drawn.some(({ shape }) => shape.kind === "point") },
    { swatch: "event", label: "出来事", shown: hasEvents },
  ]
  return items.flatMap(({ swatch, label, shown }) => (shown ? [{ swatch, label }] : []))
}

function written(value: string | number): string {
  return String(value).trim()
}
