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

function asAfterName(name: string): string {
  return name.replaceAll("前", "後").replaceAll("before", "after")
}
