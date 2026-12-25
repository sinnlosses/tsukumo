// `timeline` の出来事のラベルを、どの点線もほかの字に重ならない置き場（側・段・切る幅）に組む。

import { LABEL_FONT_PX, labelWidthPx } from "./timeline-label-width.ts"

export type TimelineEventLayout = {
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
}

/** 線とラベルのあいだの空き（CSS の 0.25em）の px。 */
const LABEL_OFFSET_PX = LABEL_FONT_PX / 4
/** ラベルの端と次のラベルの端のあいだに空ける px。 */
const LABEL_GAP_PX = 7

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

/**
 * 出来事のラベルの置き場と段。ラベルは線の同じ側にそろえ（右が基本）、どの点線もほかの字に重ねない。
 * 軸に収まらない長いラベルは切って省略記号を付ける（`maxWidthPx`）。
 * `endGutterPx` は軸の右の余白で、ラベルはそこまで伸ばせる。
 */
export function eventsOf(
  events: readonly {
    readonly time: string
    readonly label: string
    readonly title: string
    readonly marginLeft: number
  }[],
  axisPx: number,
  endGutterPx: number,
): readonly TimelineEventLayout[] {
  const labels = eventLabelsOf(
    events.map((event, index) => {
      const lineAt = (event.marginLeft / 100) * axisPx
      return {
        index,
        lineAt,
        full: labelWidthPx(`${event.time} ${event.label}`),
        after: Math.max(0, axisPx + endGutterPx - lineAt - LABEL_OFFSET_PX),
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
