// tsukumo-grid の格子が受けるキー（⌃⌥ と数字、⌥ の2度押し）の読み取りと、部屋から格子へ渡すメッセージの形と送り口、格子から部屋への知らせの読み口。
// 部屋は格子と別オリジンの iframe なので、部屋で打ったキーは格子の document に届かない。
// 部屋の側が読んで `postMessage` で格子へ渡し、格子は自分の document で打たれたものと同じに扱う。
// ⌃ だけと数字は cmux がペインの中のタブの切り替えに使うので、⌥ を足した押し方にする。

/** 部屋から格子へキーを渡すメッセージの `kind`。 */
export const GRID_KEY_MESSAGE_KIND = "tsukumo-grid-key"

/**
 * 部屋が読み込みのたびに格子へ送る、キーを渡せることの知らせの `kind`。
 * 中継を持たない古い tsukumo の部屋はこれを送らないので、格子は広げてもフォーカスを部屋へ移さない
 * （移すと、その先で打った ⌃⌥0 が格子に届かず戻れなくなる）。
 */
export const GRID_ROOM_READY_MESSAGE_KIND = "tsukumo-grid-room-ready"

/** 部屋で ⌥ が2度押しされたことを格子へ渡すメッセージの `kind`。格子は送り主の部屋と格子を行き来する。 */
export const GRID_TOGGLE_MESSAGE_KIND = "tsukumo-grid-toggle"

/**
 * 部屋が状態の語を格子へ渡すメッセージの `kind`。格子はマスの頭と番号の札に出す。
 * 部屋は最初の hello が届いてから送る（届く前の初期の姿の `none` で、格子が覚えていた印を消さない）。
 */
export const GRID_ROOM_STATUS_MESSAGE_KIND = "tsukumo-grid-room-status"

/** 格子が部屋を広げてフォーカスを移したことを、その部屋へ知らせるメッセージの `kind`。部屋は入力欄へフォーカスを渡す。 */
export const GRID_ROOM_EXPANDED_MESSAGE_KIND = "tsukumo-grid-room-expanded"

/** 2度押しとみなす、1回目と2回目の ⌥ の keydown の間隔の上限（ミリ秒）。 */
export const OPTION_DOUBLE_TAP_MS = 400

/** 部屋の状態の語。判定は `roomStatusOf` で、`none` は印を出さない。 */
export type RoomStatus = "awaiting-answer" | "working" | "failed" | "done" | "stopped" | "none"

/** 部屋から格子へ渡すメッセージ。`digit` は 0〜9（0 は格子に戻す、1〜9 はその番号の部屋を広げる）。 */
export type GridRoomMessage =
  | { readonly kind: typeof GRID_KEY_MESSAGE_KIND; readonly digit: number }
  | { readonly kind: typeof GRID_TOGGLE_MESSAGE_KIND }
  | { readonly kind: typeof GRID_ROOM_READY_MESSAGE_KIND }
  | { readonly kind: typeof GRID_ROOM_STATUS_MESSAGE_KIND; readonly status: RoomStatus }

/**
 * tsukumo-grid の格子に iframe で埋め込まれているときだけ、格子へメッセージを渡す。
 * 格子は別オリジンなので宛先を名指せない。渡すのは数字と知らせと状態の語だけで、会話の中身は載らない。
 */
export function toGrid(message: GridRoomMessage): void {
  if (window.parent === window) {
    return
  }
  window.parent.postMessage(message, "*")
}

/** 格子に埋め込まれた部屋が、親の窓（格子）から `GRID_ROOM_EXPANDED_MESSAGE_KIND` の知らせを受けたか。 */
export function isRoomExpandedMessage(event: Pick<MessageEvent, "source" | "data">): boolean {
  if (window.parent === window || event.source !== window.parent) {
    return false
  }
  const data: unknown = event.data
  return (
    typeof data === "object" &&
    data !== null &&
    "kind" in data &&
    data.kind === GRID_ROOM_EXPANDED_MESSAGE_KIND
  )
}

export type GridKeyEvent = {
  readonly code: string
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
  readonly isComposing: boolean
}

/**
 * ⌃⌥ と数字の押し方なら数字（0〜9）を返す。ほかの押し方と IME の変換中は `none`。
 * Option を伴うと `key` は記号（⌥1 は `¡`）になるので、配列に依らない `code` で読む。
 */
export function gridKeyDigit(event: GridKeyEvent): number | "none" {
  if (event.isComposing || !event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey) {
    return "none"
  }
  const match = /^(?:Digit|Numpad)(\d)$/u.exec(event.code)
  return match === null ? "none" : Number(match[1])
}

export type OptionTapEvent = GridKeyEvent & { readonly repeat: boolean }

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
