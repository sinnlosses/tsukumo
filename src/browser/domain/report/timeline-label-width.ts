// `timeline` の字の幅（px）を、字の数と全角・半角から見積もる。

import { sumBy } from "remeda"

/** 出来事のラベルの字の大きさ（`--font-label`）の見積もり（px）。 */
export const LABEL_FONT_PX = 14
/** 半角 1 字が全角 1 字に対して占める割合の見積もり。 */
const HALF_WIDTH_RATIO = 0.55

export function labelWidthPx(label: string): number {
  const em = sumBy([...label], (char) => (char.charCodeAt(0) < 0x100 ? HALF_WIDTH_RATIO : 1))
  return em * LABEL_FONT_PX
}
