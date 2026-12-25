// `timeline` の塊の本体（時刻の軸・行ごとの帯・延びた分・出来事・凡例）を、位置を % にした値に組む。

import { keys, sumBy, unique } from "remeda"

import type { ReportTimeline } from "../../../shared/report/timeline-block.ts"
import {
  MAX_TICK_SPANS,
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
  "timeline-name-emphasis",
  "timeline-name-text",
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
  "timeline-legend-swatch-emphasis-mark",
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
  /** `emphasis` に名前がある行。帯の塗りが状態の色でも、行の名前に印を付ける。 */
  readonly emphasized: boolean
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
  | "emphasis-mark"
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
  }[]
  /** 行の名前が折り返す行数の最大。項目名を左の列に置く形（`wide`）と帯の上に置く形（`stacked`）。 */
  readonly nameLines: { readonly wide: number; readonly stacked: number }
  readonly lanes: readonly TimelineLaneLayout[]
  readonly events: readonly {
    /** ラベルの前に添える時刻の字（目盛りと同じ尺度の書き方）。 */
    readonly time: string
    readonly label: string
    readonly title: string
    readonly marginLeft: number
    /** ラベルを置く段（0 が最上段）。点線はこの段から下へ伸びる。 */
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
  const { interval, ticks } = fittedTicks(rangeBounds, reading.scale, axisPx)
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
      emphasized: emphasis.has(row.name),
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
      width: index === ticks.length - 1 ? 0 : share(interval),
    })),
    nameLines: nameLinesOf(
      drawn.map(({ row }) => row.name),
      axisPx,
    ),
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
      // 塗りが差し色の行は「注目」の見本で読めるので、状態の色で塗った行があるときだけ印の見本を足す
      rowLayouts.some(({ emphasized, track }) => emphasized && track.paint !== "emphasis"),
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
/** 軸の右の余白（CSS の `--timeline-end-gutter`、6em）の px。出来事のラベルはここまで伸ばせる。 */
const END_GUTTER_PX = 72
/** 行の名前の字の大きさ（`--font-secondary`）の px。 */
const NAME_FONT_PX = 12
/** 項目名の列（11em）から、強調の印と右の空きを引いた px。 */
const NAME_COLUMN_PX = 116
/** 帯の上に置く行の名前が使えない幅（強調の印と右の空き）の px。 */
const NAME_PADDING_PX = 16
/** 字幅の見積もりに足す余裕。少なく見積もると名前の末尾が切れる。 */
const NAME_WIDTH_MARGIN = 1.1
/** 目盛りの字と次の目盛りの字のあいだに空ける px。 */
const TICK_GAP_PX = 12

function labelWidthPx(label: string): number {
  const em = sumBy([...label], (char) => (char.charCodeAt(0) < 0x100 ? HALF_WIDTH_RATIO : 1))
  return em * LABEL_FONT_PX
}

/**
 * 行の名前が折り返す行数の最大。矢印が行の高さの倍数で縦に伸びるので、行の高さは全部の行でそろえる。
 */
function nameLinesOf(names: readonly string[], axisPx: number): TimelineLayout["nameLines"] {
  const linesIn = (width: number): number =>
    Math.max(1, ...names.map((name) => wrappedLines(name, Math.max(NAME_FONT_PX, width))))
  return {
    wide: linesIn(NAME_COLUMN_PX),
    stacked: linesIn(axisPx + END_GUTTER_PX - NAME_PADDING_PX),
  }
}

/** 名前が幅 `width`（px）で折り返す行数。半角の語は途中で折らず、語1つが幅を超えるときだけ割る。 */
function wrappedLines(name: string, width: number): number {
  const words = name.trim().match(/\s+|[!-ÿ]+|\S/gu) ?? []
  return words.reduce(
    ({ lines, used }, word) => {
      const size = (labelWidthPx(word) / LABEL_FONT_PX) * NAME_FONT_PX * NAME_WIDTH_MARGIN
      // 行末の空白は幅を超えても行を増やさない
      if (word.trim() === "") return { lines, used: used + size }
      const wraps = used > 0 && used + size > width
      const end = (wraps ? 0 : used) + size
      const broken = Math.max(0, Math.ceil(end / width) - 1)
      return { lines: lines + Number(wraps) + broken, used: end - broken * width }
    },
    { lines: 1, used: 0 },
  ).lines
}

/** 目盛りの字が隣と触れない区間の数まで間引いた目盛り。 */
function fittedTicks(
  bounds: { readonly min: number; readonly max: number; readonly dateOnly: boolean },
  scale: TimelineScale,
  axisPx: number,
): ReturnType<typeof timelineTicks> {
  const ticksWithin = (maxSpans: number): ReturnType<typeof timelineTicks> =>
    timelineTicks(bounds.min, bounds.max, scale, bounds.dateOnly, maxSpans)
  for (let maxSpans = MAX_TICK_SPANS; maxSpans > 1; maxSpans -= 1) {
    const fitted = ticksWithin(maxSpans)
    const widest = Math.max(...fitted.ticks.map((tick) => labelWidthPx(tick.label)))
    if (axisPx / (fitted.ticks.length - 1) >= widest + TICK_GAP_PX) return fitted
  }
  return ticksWithin(1)
}

/** 出来事のラベル1つの横の置き場（軸の左端からの px）。 */
type EventLabel = {
  readonly index: number
  readonly lineAt: number
  readonly side: "start" | "end"
  /** 切ったあとの字の幅。 */
  readonly width: number
  readonly full: number
}

type EventRoom = {
  readonly index: number
  readonly lineAt: number
  readonly full: number
  readonly after: number
  readonly before: number
}

function eventLabelOf(room: EventRoom, side: "start" | "end"): EventLabel {
  const { index, lineAt, full } = room
  const width = Math.min(full, side === "start" ? room.after : room.before)
  return { index, lineAt, side, full, width }
}

/** ラベルの字が占める横の範囲。 */
function textSpanOf(label: EventLabel): { readonly left: number; readonly right: number } {
  const near =
    label.side === "start" ? label.lineAt + LABEL_OFFSET_PX : label.lineAt - LABEL_OFFSET_PX
  return label.side === "start"
    ? { left: near, right: near + label.width }
    : { left: near - label.width, right: near }
}

/** `label` の字が `other` の点線の位置に掛かる。掛かるなら `other` の点線は `label` より下の段から引く。 */
function coversLine(label: EventLabel, other: EventLabel): boolean {
  if (label.index === other.index) return false
  const { left, right } = textSpanOf(label)
  return other.lineAt > left - 2 && other.lineAt < right + 2
}

function labelsCollide(a: EventLabel, b: EventLabel): boolean {
  const first = textSpanOf(a)
  const second = textSpanOf(b)
  return !(
    Math.min(first.left, a.lineAt) >= Math.max(second.right, b.lineAt) + LABEL_GAP_PX ||
    Math.max(first.right, a.lineAt) + LABEL_GAP_PX <= Math.min(second.left, b.lineAt)
  )
}

/**
 * ラベルを伸ばす側。全部が右に収まれば右、全部が左に収まれば左にそろえる。
 * そろえると収まらないものがあるときだけ、1件ずつ収まる側（無ければ広い側）にする。
 */
function eventLabelsOf(rooms: readonly EventRoom[]): readonly EventLabel[] {
  if (rooms.every((room) => room.full <= room.after)) {
    return rooms.map((room) => eventLabelOf(room, "start"))
  }
  if (rooms.every((room) => room.full <= room.before)) {
    return rooms.map((room) => eventLabelOf(room, "end"))
  }
  const labels = rooms.map((room) => {
    const fitsAfter = room.full <= room.after
    const fitsBefore = room.full <= room.before
    const side = fitsAfter || (!fitsBefore && room.after >= room.before) ? "start" : "end"
    return eventLabelOf(room, side)
  })
  return untangledLabels(labels, rooms)
}

/**
 * 掛かり合いが輪になる出来事は段で分けられないので、輪の中の左へ伸ばした側を1件ずつ右へ戻す。
 * 右へ伸ばしたものどうしは輪にならない。
 */
function untangledLabels(
  labels: readonly EventLabel[],
  rooms: readonly EventRoom[],
): readonly EventLabel[] {
  const at = labels.findIndex((label) => label.side === "end" && coversBackTo(label, labels))
  const room = rooms[at]
  return room === undefined
    ? labels
    : untangledLabels(labels.with(at, eventLabelOf(room, "start")), rooms)
}

/** `origin` の字から掛かる点線の持ち主を順に辿ると、`origin` の点線に戻る。 */
function coversBackTo(origin: EventLabel, labels: readonly EventLabel[]): boolean {
  const reached = new Set<EventLabel>()
  const pending = [origin]
  for (let label = pending.pop(); label !== undefined; label = pending.pop()) {
    for (const other of labels) {
      if (reached.has(other) || !coversLine(label, other)) continue
      if (other === origin) return true
      reached.add(other)
      pending.push(other)
    }
  }
  return false
}

/**
 * ラベルの段。点線は自分の段から下へ伸びるので、ほかの字に点線が掛かる出来事は、その字より下の段に置く。
 * 字に掛かられる側を後に置くため、掛ける側から順に決める。
 */
function eventLevelsOf(labels: readonly EventLabel[]): ReadonlyMap<number, number> {
  const pending = labels.toSorted((a, b) => a.lineAt - b.lineAt)
  const placed: { readonly label: EventLabel; readonly level: number }[] = []
  while (pending.length > 0) {
    const free = pending.findIndex(
      (candidate) => !pending.some((other) => coversLine(other, candidate)),
    )
    for (const label of pending.splice(free, 1)) {
      const above = placed.filter((other) => coversLine(other.label, label))
      let level = Math.max(-1, ...above.map((other) => other.level)) + 1
      while (placed.some((other) => other.level === level && labelsCollide(other.label, label))) {
        level += 1
      }
      placed.push({ label, level })
    }
  }
  return new Map(placed.map(({ label, level }) => [label.index, level]))
}

/**
 * 出来事のラベルの置き場と段。ラベルは線の同じ側にそろえ（右が基本）、どの点線もほかの字に重ねない。
 * 軸に収まらない長いラベルは切って省略記号を付ける（`maxWidthPx`）。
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
  const labels = eventLabelsOf(
    events.map((event, index) => {
      const lineAt = (event.marginLeft / 100) * axisPx
      return {
        index,
        lineAt,
        full: labelWidthPx(`${event.time} ${event.label}`),
        after: Math.max(0, axisPx + END_GUTTER_PX - lineAt - LABEL_OFFSET_PX),
        before: Math.max(0, lineAt - LABEL_OFFSET_PX),
      }
    }),
  )
  const levels = eventLevelsOf(labels)
  return events.map((event, index) => {
    const label = labels[index]
    return {
      ...event,
      level: levels.get(index) ?? 0,
      side: label?.side ?? "start",
      ...(label !== undefined && label.width < label.full
        ? { maxWidthPx: Math.floor(label.width) }
        : {}),
    }
  })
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
  hasEmphasisMark: boolean,
): TimelineLayout["legend"] {
  const emphasized = paints.has("emphasis")
  const items: readonly {
    readonly swatch: TimelineLegendSwatch
    readonly label: string
    readonly shown: boolean
  }[] = [
    { swatch: "emphasis", label: "注目", shown: emphasized },
    { swatch: "plain", label: "ほか", shown: emphasized },
    { swatch: "emphasis-mark", label: "注目の行", shown: hasEmphasisMark },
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
