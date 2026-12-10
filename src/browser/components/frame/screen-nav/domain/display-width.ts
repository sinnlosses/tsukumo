// 字の表示幅を、全角1・半角0.5で数える。
// 半角は ASCII の印字できる字（U+0020〜U+007E）と半角カナ（U+FF61〜U+FF9F）。

import { sumBy } from "remeda"

const HALF_WIDTH = /^[ -~｡-ﾟ]$/u

export function displayWidth(text: string): number {
  return sumBy([...text], (char) => (HALF_WIDTH.test(char) ? 0.5 : 1))
}
