// `timeline` の塊の時刻の読み（尺度の判別・分の値・誤り）と、軸の目盛り。

import { unique } from "remeda"

import type { ReportTimeline } from "./timeline-block.ts"

export type TimelineScale = "clock" | "iso" | "minutes"

/** `row`・`event` は1始まり。 */
export type TimelinePlace =
  | { readonly kind: "row"; readonly row: number }
  | { readonly kind: "event"; readonly event: number }
  | { readonly kind: "emphasis" }

export type TimelineFaultReason =
  | "unreadable"
  | "mixed-scale"
  | "not-ascending"
  | "end-before-start"
  | "unknown-emphasis"
  | "unknown-after"
  | "ambiguous-after"
  | "cyclic-after"
  | "uncertain-before-end"

export type TimelineFault = { readonly place: TimelinePlace; readonly reason: TimelineFaultReason }

/**
 * 値は軸の上の分。読めない・尺度の割れた値は `undefined`。
 * `end` は一点の行でも、`uncertain` は区間を省いた行でも `undefined`。
 * `dateOnly` の図の `end`・`extra`・`uncertain` は、書かれた日の翌日の 0 時（その日の終わりまでを含む）。
 */
export type TimelineRowReading = {
  readonly start?: number
  readonly end?: number
  readonly extra: readonly (number | undefined)[]
  readonly uncertain?: number
}

export type TimelineReading = {
  /** 読めた値が1つも無ければ `minutes`。 */
  readonly scale: TimelineScale
  /** ISO の値がすべて日付だけで書かれている。 */
  readonly dateOnly: boolean
  readonly rows: readonly TimelineRowReading[]
  readonly events: readonly (number | undefined)[]
  /** 行 → 出来事 → `emphasis` の順。同じ場所・同じ理由は1つにまとめる。 */
  readonly faults: readonly TimelineFault[]
}

export type TimelineTick = {
  readonly at: number
  readonly label: string
}

/** 目盛りの数（区間の数）の上限。 */
export const MAX_TICK_SPANS = 8

export const MINUTES_PER_DAY = 1440

/** 1日より先は1日の 2・5・10・20・50… 倍。100万日で打ち切る（分の値はそこまで広がらない）。 */
const INTERVAL_CANDIDATES: readonly number[] = [
  1,
  2,
  5,
  10,
  30,
  60,
  360,
  MINUTES_PER_DAY,
  ...Array.from({ length: 6 }, (_, power) =>
    [2, 5, 10].map((multiplier) => MINUTES_PER_DAY * multiplier * 10 ** power),
  ).flat(),
]

/** 日付だけの図の間隔。1日・2日の先は週の倍数（7日・14日・28日…）で、100万日の手前で打ち切る。 */
const DATE_ONLY_INTERVAL_CANDIDATES: readonly number[] = [
  1,
  2,
  ...Array.from({ length: 18 }, (_, power) => 7 * 2 ** power),
].map((days) => days * MINUTES_PER_DAY)

const CLOCK_PATTERN = /^(\d{1,2}):(\d{2})$/

const ISO_PATTERN = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}(?::\d{2})?))?(Z|[+-]\d{2}:\d{2})?$/

const MINUTES_PATTERN = /^-?\d+(?:\.\d+)?$/

/** 塊の時刻を読み、尺度・分の値・誤りを返す。 */
export function readTimeline(block: ReportTimeline): TimelineReading {
  const reads = [
    ...block.rows.flatMap((row) => [row.start, row.end, ...row.extra, row.uncertain.until]),
    ...block.events.map((event) => event.at),
  ].flatMap((value) => {
    const read = readValue(value)
    return typeof read === "object" ? [read] : []
  })
  const scaleKind = reads.at(0)?.kind
  const scale = scaleKind === undefined ? "minutes" : scaleOfKind(scaleKind)
  const dateOnly =
    scale === "iso" &&
    reads.filter((read) => read.kind === scaleKind).every((read) => read.dateOnly)
  const valueAt = (value: string | number): PlacedValue => {
    const read = readValue(value)
    if (read === "omitted") return { kind: "omitted" }
    if (read === undefined) return { kind: "fault", fault: "unreadable" }
    if (read.kind !== scaleKind) return { kind: "fault", fault: "mixed-scale" }
    return { kind: "placed", minutes: read.minutes }
  }
  const endShift = dateOnly ? MINUTES_PER_DAY : 0
  const endValueAt = (value: string | number): PlacedValue => {
    const placed = valueAt(value)
    return placed.kind === "placed" ? { ...placed, minutes: placed.minutes + endShift } : placed
  }

  const rowValues = block.rows.map((row) => ({
    start: valueAt(row.start),
    end: endValueAt(row.end),
    extra: row.extra.map(endValueAt),
    uncertain: endValueAt(row.uncertain.until),
  }))
  const rows = rowValues.map((values): TimelineRowReading => ({
    start: minutesOf(values.start),
    end: minutesOf(values.end),
    extra: values.extra.map(minutesOf),
    uncertain: minutesOf(values.uncertain),
  }))
  const afterReasons = afterFaultsOf(block.rows)
  const rowFaults = block.rows.flatMap((row, index): readonly TimelineFault[] => {
    const values = rowValues[index]
    const reading = rows[index]
    if (values === undefined || reading === undefined) return []
    const previousStart = block.rows
      .slice(0, index)
      .flatMap((other, at) => (other.lane === row.lane ? [rows[at]?.start] : []))
      .findLast((start) => start !== undefined)
    const reasons: readonly TimelineFaultReason[] = [
      ...[values.start, values.end, ...values.extra, values.uncertain].flatMap(faultsOf),
      ...reasonIf(
        reading.start !== undefined && previousStart !== undefined && reading.start < previousStart,
        "not-ascending",
      ),
      ...reasonIf(
        reading.start !== undefined &&
          reading.end !== undefined &&
          reading.end - endShift < reading.start,
        "end-before-start",
      ),
      ...reasonIf(!extraAscends(row.end, reading), "not-ascending"),
      ...reasonIf(!uncertainFollowsEnd(row, reading), "uncertain-before-end"),
      ...(afterReasons[index] ?? []),
    ]
    return unique(reasons).map((reason) => ({
      place: { kind: "row", row: index + 1 },
      reason,
    }))
  })

  const eventValues = block.events.map((event) => valueAt(event.at))
  const events = eventValues.map(minutesOf)
  const eventFaults = eventValues.flatMap((value, index): readonly TimelineFault[] => {
    const at = minutesOf(value)
    const previous = events.slice(0, index).findLast((other) => other !== undefined)
    const reasons = unique([
      ...faultsOf(value),
      ...reasonIf(at !== undefined && previous !== undefined && at < previous, "not-ascending"),
    ])
    return reasons.map((reason) => ({ place: { kind: "event", event: index + 1 }, reason }))
  })

  const names = new Set(block.rows.map((row) => row.name))
  const emphasisFaults: readonly TimelineFault[] = block.emphasis.some((name) => !names.has(name))
    ? [{ place: { kind: "emphasis" }, reason: "unknown-emphasis" }]
    : []

  return {
    scale,
    dateOnly,
    rows,
    events,
    faults: [...rowFaults, ...eventFaults, ...emphasisFaults],
  }
}

/**
 * 最小〜最大の範囲の目盛り。間隔は区間の数が {@link MAX_TICK_SPANS} 以下になる最小の候補で、
 * 軸の端は最小を切り下げ・最大を切り上げた間隔の倍数（1日以上の間隔の ISO は最小の日の 0 時から数える）。
 * 範囲が0なら区間は1つ。`dateOnly` なら間隔は1日・2日か、週の倍数。
 * 区間の数を `maxSpans` 以下に間引くときは、その間隔の整数倍にして、軸の右端を倍数の位置まで延ばす
 * （目盛りは常に等間隔に並ぶ）。
 */
export function timelineTicks(
  min: number,
  max: number,
  scale: TimelineScale,
  dateOnly = false,
  maxSpans = MAX_TICK_SPANS,
): { readonly interval: number; readonly ticks: readonly TimelineTick[] } {
  const candidates = dateOnly ? DATE_ONLY_INTERVAL_CANDIDATES : INTERVAL_CANDIDATES
  const base =
    candidates.find((candidate) => spanCount(min, max, candidate, scale) <= MAX_TICK_SPANS) ??
    candidates.at(-1) ??
    MINUTES_PER_DAY
  const from = axisStart(min, base, scale)
  const step = Math.max(1, Math.ceil(spanCount(min, max, base, scale) / Math.max(1, maxSpans)))
  const interval = base * step
  const ats = Array.from(
    { length: Math.max(1, Math.ceil((max - from) / interval)) + 1 },
    (_, index) => from + index * interval,
  )
  const crossesYear = scale === "iso" && utcYearOf(ats[0] ?? from) !== utcYearOf(ats.at(-1) ?? from)
  return {
    interval,
    ticks: ats.map((at, index) => {
      const previous = ats[index - 1]
      const withYear =
        crossesYear && (previous === undefined || utcYearOf(previous) !== utcYearOf(at))
      return {
        at,
        label: tickLabel(
          at,
          previous !== undefined && sameUtcDay(previous, at),
          interval,
          scale,
          withYear,
        ),
      }
    }),
  }
}

/**
 * 分の長さの字。分の尺度は分のまま、`clock` と ISO は大きい単位から2つまで（0 の下位は省く）。
 */
export function timelineDurationLabel(minutes: number, scale: TimelineScale): string {
  if (scale === "minutes") return `${String(Math.round(minutes * 100) / 100)}分`
  const total = Math.round(minutes)
  const days = Math.floor(total / MINUTES_PER_DAY)
  const hours = Math.floor((total % MINUTES_PER_DAY) / 60)
  const rest = total % 60
  const parts: readonly (readonly [number, string])[] =
    days > 0
      ? [
          [days, "日"],
          [hours, "時間"],
        ]
      : hours > 0
        ? [
            [hours, "時間"],
            [rest, "分"],
          ]
        : [[rest, "分"]]
  return parts
    .filter(([count], index) => index === 0 || count > 0)
    .map(([count, unit]) => `${String(count)}${unit}`)
    .join("")
}

/**
 * 1点の時刻の字。分の尺度は目盛りの単位によらず `n分`、`clock` は `HH:MM`、ISO は `HH:MM`。
 * ISO は `range`（図に載る最小と最大の分）が日をまたぐときだけ `M/D` を前に添える（目盛りの書き方とは独立）。
 */
export function timelineInstantLabel(
  at: number,
  scale: TimelineScale,
  range: { readonly min: number; readonly max: number; readonly dateOnly?: boolean },
): string {
  switch (scale) {
    case "minutes":
      return `${String(Math.round(at * 100) / 100)}分`
    case "clock":
      return hourMinute(Math.floor(at / 60), at % 60)
    case "iso": {
      const date = Temporal.Instant.fromEpochMilliseconds(at * 60_000).toZonedDateTimeISO("UTC")
      const withYear = utcYearOf(range.min) !== utcYearOf(range.max)
      if (range.dateOnly === true) return dateLabel(date, withYear)
      const time = hourMinute(date.hour, date.minute)
      return sameUtcDay(range.min, range.max) ? time : `${dateLabel(date, withYear)} ${time}`
    }
  }
}

type ValueKind = "clock" | "minutes" | `iso${string}`

type ReadValue = {
  readonly kind: ValueKind
  readonly minutes: number
  /** ISO で時刻を書かなかった値。 */
  readonly dateOnly?: boolean
}

type PlacedValue =
  | { readonly kind: "placed"; readonly minutes: number }
  | { readonly kind: "omitted" }
  | { readonly kind: "fault"; readonly fault: "unreadable" | "mixed-scale" }

function minutesOf(value: PlacedValue): number | undefined {
  return value.kind === "placed" ? value.minutes : undefined
}

function faultsOf(value: PlacedValue): readonly TimelineFaultReason[] {
  return value.kind === "fault" ? [value.fault] : []
}

function reasonIf(condition: boolean, reason: TimelineFaultReason): readonly TimelineFaultReason[] {
  return condition ? [reason] : []
}

function readValue(value: string | number): ReadValue | "omitted" | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? { kind: "minutes", minutes: value } : undefined
  }
  const text = value.trim()
  if (text === "") return "omitted"
  if (MINUTES_PATTERN.test(text)) return { kind: "minutes", minutes: Number(text) }
  const clock = CLOCK_PATTERN.exec(text)
  if (clock !== null) {
    const hour = Number(clock[1])
    const minute = Number(clock[2])
    return hour <= 23 && minute <= 59 ? { kind: "clock", minutes: hour * 60 + minute } : undefined
  }
  const iso = ISO_PATTERN.exec(text)
  if (iso === null) return undefined
  const [, date = "", time, zone = ""] = iso
  // 時差は時刻があるときだけ書ける。値は書かれた壁時計のまま読み、時差は尺度の目印にだけ使う
  if (time === undefined && zone !== "") return undefined
  try {
    const dateTime = Temporal.PlainDateTime.from(`${date}T${time ?? "00:00"}`, {
      overflow: "reject",
    })
    return {
      kind: `iso${zone}`,
      minutes: dateTime.toZonedDateTime("UTC").epochMilliseconds / 60_000,
      dateOnly: time === undefined,
    }
  } catch {
    // 日時として読めない値は目盛りにならない
    return undefined
  }
}

function scaleOfKind(kind: ValueKind): TimelineScale {
  return kind === "clock" || kind === "minutes" ? kind : "iso"
}

/** 一点の行（`end` を省いた行）に `extra` は書けない。`extra` は `end` より後で昇順。 */
function extraAscends(writtenEnd: string | number, reading: TimelineRowReading): boolean {
  if (reading.extra.length === 0) return true
  if (readValue(writtenEnd) === "omitted") return false
  const chain = [reading.end, ...reading.extra].filter((value) => value !== undefined)
  return chain.every((value, index) => index === 0 || value > (chain[index - 1] ?? value))
}

/** 一点の行に `uncertain` は書けない。`uncertain` は終わり（`extra` の最後）より後。 */
function uncertainFollowsEnd(
  row: ReportTimeline["rows"][number],
  reading: TimelineRowReading,
): boolean {
  if (readValue(row.uncertain.until) === "omitted") return true
  if (readValue(row.end) === "omitted") return false
  const lastEnd = [reading.end, ...reading.extra].findLast((value) => value !== undefined)
  if (reading.uncertain === undefined || lastEnd === undefined) return true
  return reading.uncertain > lastEnd
}

/** 行ごとの `after` の誤り。循環は名前で1つに決まる行どうしの辺だけで辿る。 */
function afterFaultsOf(rows: ReportTimeline["rows"]): readonly (readonly TimelineFaultReason[])[] {
  const indexesByName = Map.groupBy(
    rows.map((row, index) => ({ name: row.name, index })),
    ({ name }) => name,
  )
  const targetsOf = rows.map((row) =>
    row.after.flatMap((name) => {
      const found = indexesByName.get(name) ?? []
      return found.length === 1 ? found.map(({ index }) => index) : []
    }),
  )
  const reaches = (from: number, goal: number): boolean => {
    const seen = new Set<number>()
    const pending = [...(targetsOf[from] ?? [])]
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (next === goal) return true
      if (seen.has(next)) continue
      seen.add(next)
      pending.push(...(targetsOf[next] ?? []))
    }
    return false
  }
  return rows.map((row, index) =>
    unique(
      row.after.flatMap((name): readonly TimelineFaultReason[] => {
        const count = indexesByName.get(name)?.length ?? 0
        if (name.trim() === "" || count === 0) return ["unknown-after"]
        return count > 1 ? ["ambiguous-after"] : []
      }),
    ).concat(reasonIf(reaches(index, index), "cyclic-after")),
  )
}

/** 1日以上の間隔の ISO は最小の日の 0 時から数え、それ以外は間隔の倍数に切り下げる。 */
function axisStart(min: number, interval: number, scale: TimelineScale): number {
  const unit = scale === "iso" && interval >= MINUTES_PER_DAY ? MINUTES_PER_DAY : interval
  return Math.floor(min / unit) * unit
}

function spanCount(min: number, max: number, interval: number, scale: TimelineScale): number {
  const from = axisStart(min, interval, scale)
  const to = from + Math.ceil((max - from) / interval) * interval
  return Math.max(1, Math.round((to - from) / interval))
}

function utcYearOf(minutes: number): number {
  return utcDayOf(minutes).year
}

function sameUtcDay(a: number, b: number): boolean {
  return utcDayOf(a).equals(utcDayOf(b))
}

function utcDayOf(minutes: number): Temporal.PlainDate {
  return Temporal.Instant.fromEpochMilliseconds(minutes * 60_000)
    .toZonedDateTimeISO("UTC")
    .toPlainDate()
}

function tickLabel(
  at: number,
  continuesDay: boolean,
  interval: number,
  scale: TimelineScale,
  withYear: boolean,
): string {
  switch (scale) {
    case "minutes":
      if (interval >= MINUTES_PER_DAY) return `${String(at / MINUTES_PER_DAY)}日`
      return interval >= 60 ? `${String(at / 60)}時間` : `${String(at)}分`
    case "clock":
      return hourMinute(Math.floor(at / 60), at % 60)
    case "iso": {
      const date = Temporal.Instant.fromEpochMilliseconds(at * 60_000).toZonedDateTimeISO("UTC")
      const day = dateLabel(date, withYear)
      if (interval >= MINUTES_PER_DAY) return day
      const time = hourMinute(date.hour, date.minute)
      return continuesDay ? time : `${day} ${time}`
    }
  }
}

function dateLabel(date: Temporal.ZonedDateTime, withYear: boolean): string {
  const day = `${String(date.month)}/${String(date.day)}`
  return withYear ? `${String(date.year)}/${day}` : day
}

function hourMinute(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(Math.round(minute)).padStart(2, "0")}`
}
