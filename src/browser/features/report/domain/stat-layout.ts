// 数のカード（`stats` の項目）の、前の値の色・折れ線の点・割合の帯の幅・目標の達否。
// Markdown に組む側と React の部品が、同じ決まりを読む。

import type { LeafComponent } from "../../../../shared/report/report-block.ts"
import { UNIT_NUMBER_PATTERN } from "../../../../shared/report/report-unit-number.ts"
import { NUMERIC_CELL_PATTERN, numericCellMagnitude } from "./table-layout.ts"

type StatItem = Extract<LeafComponent, { readonly kind: "stats" }>["items"][number]

type Point = { readonly x: number; readonly y: number }

export type StatLayout = {
  /** 値の中で一番長い数の並びの字数（数が無ければ 0）。長い数の字の大きさを札の幅に合わせる。 */
  readonly valueDigits: number
  readonly beforeTone: "plain" | "better" | "worse"
  readonly spark:
    | { readonly kind: "none" }
    | { readonly kind: "line"; readonly points: readonly Point[]; readonly last: Point }
  readonly meter: { readonly kind: "none" } | { readonly kind: "meter"; readonly percent: number }
  readonly target:
    | { readonly kind: "none" }
    | { readonly kind: "target"; readonly verdict: "met" | "missed" | "unknown" }
  readonly change:
    | { readonly kind: "none" }
    | {
        readonly kind: "change"
        readonly arrow: "up" | "down" | "none"
        readonly tone: "plain" | "better" | "worse"
      }
}

export const STAT_SPARK_WIDTH = 48
export const STAT_SPARK_HEIGHT = 12
export const STAT_SPARK_RADIUS = 1.2
const STAT_SPARK_MARGIN = 1.5
const STAT_SPARK_MIN_POINTS = 3

export function statLayoutOf(item: StatItem): StatLayout {
  return {
    valueDigits: valueDigitsOf(item.value),
    beforeTone: beforeToneOf(item),
    spark: sparkOf(item.series),
    meter: meterOf(item.value, item.total),
    target: targetOf(item),
    change: changeOf(item),
  }
}

/** 値の中の数の並び（`1,234,567,890`・`99.99`）の一番長い字数。数が無ければ 0。 */
function valueDigitsOf(value: string): number {
  const runs = value.match(/[0-9][0-9,.]*/g) ?? []
  return Math.max(0, ...runs.map((run) => run.length))
}

/** 前と後がどちらも数のときだけ、増えたか減ったか。 */
function movementOf({ before, value }: StatItem): "up" | "down" | "none" {
  if (!NUMERIC_CELL_PATTERN.test(before) || !NUMERIC_CELL_PATTERN.test(value)) {
    return "none"
  }
  const from = numericCellMagnitude(before)
  const to = numericCellMagnitude(value)
  if (from === to) {
    return "none"
  }
  return to > from ? "up" : "down"
}

/** 前と後がどちらも数で `better` があるときだけ、増減が良い向きなら `better`・逆なら `worse`。差は計算しない。 */
function beforeToneOf(item: StatItem): StatLayout["beforeTone"] {
  const movement = movementOf(item)
  if (item.better === "" || movement === "none") {
    return "plain"
  }
  return movement === item.better ? "better" : "worse"
}

/** 差の字があるときだけ、増減の記号と `beforeToneOf` と同じ向きの色を決める。 */
function changeOf(item: StatItem): StatLayout["change"] {
  if (item.change.trim() === "") {
    return { kind: "none" }
  }
  return { kind: "change", arrow: movementOf(item), tone: beforeToneOf(item) }
}

/** 3つ以上の数の並びを、語の高さの折れ線（最新の点だけ円）にする。最大が上、全部同じなら中央。座標は小数 1 桁に丸める。 */
function sparkOf(series: readonly number[]): StatLayout["spark"] {
  if (series.length < STAT_SPARK_MIN_POINTS) {
    return { kind: "none" }
  }
  const low = Math.min(...series)
  const high = Math.max(...series)
  const points = series.map((number, index) => ({
    x: round(
      STAT_SPARK_MARGIN +
        (index * (STAT_SPARK_WIDTH - 2 * STAT_SPARK_MARGIN)) / (series.length - 1),
    ),
    y: round(
      high === low
        ? STAT_SPARK_HEIGHT / 2
        : STAT_SPARK_MARGIN +
            ((high - number) / (high - low)) * (STAT_SPARK_HEIGHT - 2 * STAT_SPARK_MARGIN),
    ),
  }))
  const last = points.at(-1)
  return last === undefined ? { kind: "none" } : { kind: "line", points, last }
}

function round(number: number): number {
  return Math.round(number * 10) / 10
}

/** 数と全体の数がどちらも数字で、数が全体に収まるときだけ、割合の帯の幅（%）を返す。 */
function meterOf(value: string, total: string): StatLayout["meter"] {
  if (!NUMERIC_CELL_PATTERN.test(value) || !NUMERIC_CELL_PATTERN.test(total)) {
    return { kind: "none" }
  }
  const part = numericCellMagnitude(value)
  const whole = numericCellMagnitude(total)
  if (whole <= 0 || part < 0 || part > whole) {
    return { kind: "none" }
  }
  return { kind: "meter", percent: Math.round((part / whole) * 100) }
}

/**
 * 数と目標がどちらも単位の同じ数で `better` があるときだけ、`up` なら以上・`down` なら以下で達否を決める（等しければ達成）。
 * 比べられないときは `unknown`。差は計算しない。
 */
function targetOf({ value, target, better }: StatItem): StatLayout["target"] {
  if (target.trim() === "") {
    return { kind: "none" }
  }
  const actual = unitNumberOf(value)
  const goal = unitNumberOf(target)
  if (
    better === "" ||
    actual.kind === "none" ||
    goal.kind === "none" ||
    actual.unit !== goal.unit
  ) {
    return { kind: "target", verdict: "unknown" }
  }
  const met = better === "up" ? actual.number >= goal.number : actual.number <= goal.number
  return { kind: "target", verdict: met ? "met" : "missed" }
}

/** `99.9%`・`500ms`・`312 件` を数と末尾の単位の字に割る。 */
function unitNumberOf(
  text: string,
):
  | { readonly kind: "none" }
  | { readonly kind: "number"; readonly number: number; readonly unit: string } {
  const groups = UNIT_NUMBER_PATTERN.exec(text.trim())?.groups
  const number = groups?.["number"]
  if (groups === undefined || number === undefined) {
    return { kind: "none" }
  }
  return { kind: "number", number: numericCellMagnitude(number), unit: groups["unit"] ?? "" }
}
