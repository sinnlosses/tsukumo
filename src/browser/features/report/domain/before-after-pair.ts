// 表の見出しやグラフの系列名の2つが前後の対かどうかと、どちらが前かの判定。

/** 一方の「前」を「後」（`before` を `after`）に読み替えると他方になる2つの名前。順番は問わない。 */
export function isBeforeAfterPair(left: string, right: string): boolean {
  return isBeforeOf(left, right) || isBeforeOf(right, left)
}

/** `name` が、前後の対の前の側で、`other` が後の側か。 */
export function isBeforeOf(name: string, other: string): boolean {
  const [before, after] = [name.toLowerCase(), other.toLowerCase()]
  return before !== after && asAfterName(before) === after
}

/**
 * 2つの名前が、全体を分ける区分の名前（午前・前半・前期・前編と、その後の側）だけで違うか。順番は問わない。
 * 変化の前後ではないので、色の対にしない側が使う。
 */
export function isDivisionPair(left: string, right: string): boolean {
  return (
    left !== right && (asLaterDivisionName(left) === right || asLaterDivisionName(right) === left)
  )
}

// 「導入前期間」「導入前半年」は変化の前なので、後ろに「間」「年」が続く並びは区分にしない
const EARLIER_DIVISION = /午前|前半(?!年)|前期(?!間)|前編/g

function asLaterDivisionName(name: string): string {
  return name.replace(EARLIER_DIVISION, (division) => division.replace("前", "後"))
}

function asAfterName(name: string): string {
  return name.replaceAll("前", "後").replaceAll("before", "after")
}
