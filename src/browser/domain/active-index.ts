// 探す欄の ↑↓ で選ぶ、並びの中の位置。

/** 位置を1つ動かす。端で止まり、並びが0件なら -1。範囲外からの ↓ は先頭、↑ は末尾。 */
export function moveActiveIndex(current: number, delta: 1 | -1, count: number): number {
  if (count <= 0) {
    return -1
  }
  if (current < 0 || current >= count) {
    return delta === 1 ? 0 : count - 1
  }
  return Math.min(count - 1, Math.max(0, current + delta))
}
