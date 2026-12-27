// ⌥ の2度押しの読み取り。

import type { SessionKeyEvent } from "./session-key.ts"

/** 2度押しとみなす、1回目と2回目の ⌥ の keydown の間隔の上限（ミリ秒）。 */
const OPTION_DOUBLE_TAP_MS = 400

export type OptionTapEvent = SessionKeyEvent & { readonly repeat: boolean }

/** 直前に単独の ⌥ を押した時刻。別のキーを打つと消える。 */
export type OptionTapState = { readonly lastTapAt?: number }

/**
 * keydown を1つ読み、⌥ の2度押しが成立したかを返す。
 * ⌥ と別のキーの組み合わせ（記号の入力）のあいだに挟まった ⌥ では成立させないため、⌥ 以外の keydown で数え直す。
 */
export function readOptionDoubleTap(
  state: OptionTapState,
  event: OptionTapEvent,
  now: number,
): { readonly state: OptionTapState; readonly doubleTap: boolean } {
  const isLoneOption =
    (event.code === "AltLeft" || event.code === "AltRight") &&
    !event.repeat &&
    !event.isComposing &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  if (!isLoneOption) {
    return { state: {}, doubleTap: false }
  }
  if (state.lastTapAt !== undefined && now - state.lastTapAt <= OPTION_DOUBLE_TAP_MS) {
    return { state: {}, doubleTap: true }
  }
  return { state: { lastTapAt: now }, doubleTap: false }
}
