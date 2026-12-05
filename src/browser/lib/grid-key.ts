// tsukumo-grid の格子が受けるキー（⌃⌥ と数字）の読み取りと、部屋から格子へ渡すメッセージの形。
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

/** 部屋から格子へ渡すメッセージ。`digit` は 0〜9（0 は格子に戻す、1〜9 はその番号の部屋を広げる）。 */
export type GridRoomMessage =
  | { readonly kind: typeof GRID_KEY_MESSAGE_KIND; readonly digit: number }
  | { readonly kind: typeof GRID_ROOM_READY_MESSAGE_KIND }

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
