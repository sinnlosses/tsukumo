// ハブの格子が受けるキー（⌃⌥ と数字、⌃⌥A、⌥ の2度押し）の読み取りと、部屋から格子へ渡すメッセージの形と送り口、格子から部屋への知らせの読み口。
// 部屋は格子と別オリジンの iframe なので、部屋で打ったキーは格子の document に届かない。
// 部屋の側が読んで `postMessage` で格子へ渡し、格子は自分の document で打たれたものと同じに扱う。
// ⌃ だけと数字は cmux がペインの中のタブの切り替えに使うので、⌥ を足した押し方にする。
// 一覧の行の様子（`GridRoomDigest`）は会話の中身を含むので、格子が要求で名乗ったオリジンへだけ `toNamedGrid` で送る。

/** 部屋から格子へキーを渡すメッセージの `kind`。 */
export const GRID_KEY_MESSAGE_KIND = "tsukumo-grid-key"

/**
 * 部屋が読み込みのたびに格子へ送る、キーを渡せることの知らせの `kind`。
 * 中継を持たない古い tsukumo の部屋はこれを送らないので、格子は開いてもフォーカスを部屋へ移さない
 * （移すと、その先で打った ⌃⌥0 が格子に届かず戻れなくなる）。
 */
export const GRID_ROOM_READY_MESSAGE_KIND = "tsukumo-grid-room-ready"

/** 部屋で ⌥ が2度押しされたことを格子へ渡すメッセージの `kind`。格子は送り主の部屋と格子を行き来する。 */
export const GRID_TOGGLE_MESSAGE_KIND = "tsukumo-grid-toggle"

/**
 * 部屋が状態の語を格子へ渡すメッセージの `kind`。格子はサイドバーの行に出す。
 * 部屋は最初の hello が届いてから送る（届く前の初期の姿の `none` で、格子が覚えていた印を消さない）。
 */
export const GRID_ROOM_STATUS_MESSAGE_KIND = "tsukumo-grid-room-status"

/** 格子が部屋を開いてフォーカスを移したことを、その部屋へ知らせるメッセージの `kind`。部屋は入力欄へフォーカスを渡す。 */
export const GRID_ROOM_EXPANDED_MESSAGE_KIND = "tsukumo-grid-room-expanded"

/** 格子が部屋へ、一覧の行の様子を求める知らせの `kind`。部屋はこの知らせの送り主のオリジンへだけ様子を送る。 */
export const GRID_DIGEST_REQUEST_MESSAGE_KIND = "tsukumo-grid-digest-request"

/** 部屋が格子へ渡す一覧の行の様子の `kind`。会話の中身（今のフェーズの名前・最新のセリフ）を含むので宛先を名指す。 */
export const GRID_ROOM_DIGEST_MESSAGE_KIND = "tsukumo-grid-room-digest"

/** 帯の区間の4語。格子のページの受け口も同じ表で確かめる。 */
export const GRID_ROOM_SEGMENTS = ["done", "current", "asking", "upcoming"] as const

export type GridRoomSegment = (typeof GRID_ROOM_SEGMENTS)[number]

/**
 * 一覧の行の様子。字は部屋の帯と同じもので、格子のページは字を作らない。
 * `faceUrl` は部屋のオリジンの `/character/…` の絶対 URL で、顔の無いパックは省く。`latestSpeech` はまだセリフが無ければ省く。
 * `accent` は部屋の画面の差し色（`#rrggbb`）で、差し色の無いパックと、この欄より前の部屋は省く。
 */
export type GridRoomDigest = {
  readonly speaker: string
  readonly faceUrl?: string
  readonly accent?: string
  readonly progress: GridRoomProgress
  readonly latestSpeech?: string
}

/**
 * 帯の進行。`none` は部屋が帯を出していないとき。
 * `position` は「2/4」、`elapsed` は帯の時間の字（「経過 12秒」など）、`estimate` は「あと1〜2分」。
 */
export type GridRoomProgress =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      readonly segments: readonly GridRoomSegment[]
      readonly position?: string
      readonly headLabel: string
      readonly elapsed: string
      readonly estimate?: string
    }

/** 格子が要求で名乗ったオリジン。作れるのは {@link gridDigestRequestOriginOf} だけ。 */
export type GridOrigin = string & { readonly __brand: "GridOrigin" }

const GRID_ORIGIN_PATTERN = /^http:\/\/127\.0\.0\.1:\d{1,5}$/u

/** 2度押しとみなす、1回目と2回目の ⌥ の keydown の間隔の上限（ミリ秒）。 */
const OPTION_DOUBLE_TAP_MS = 400

/** 部屋の状態の語。判定は `roomStatusOf` で、`none` は印を出さない。 */
export type RoomStatus = "awaiting-answer" | "working" | "failed" | "done" | "stopped" | "none"

/** 答え待ちの部屋へ移る操作の字。部屋が送る知らせと、格子が比べる字は、この1つの定数から来る。 */
export const GRID_JUMP_AWAITING_COMMAND = "jump-awaiting"

/** 部屋から格子へキーで頼む操作。字を足したときも、知らない字を受けた格子は何もしない。 */
export type GridKeyCommand = typeof GRID_JUMP_AWAITING_COMMAND

/**
 * 部屋から格子へ渡すメッセージ。`digit` は 0〜9（0 は格子に戻す、1〜9 はその番号の部屋を開く）。
 * `command` つきの `GRID_KEY_MESSAGE_KIND` は `digit` を持たないので、`digit` だけを読む更新前の格子は受けても何もしない。
 */
export type GridRoomMessage =
  | { readonly kind: typeof GRID_KEY_MESSAGE_KIND; readonly digit: number }
  | { readonly kind: typeof GRID_KEY_MESSAGE_KIND; readonly command: GridKeyCommand }
  | { readonly kind: typeof GRID_TOGGLE_MESSAGE_KIND }
  | { readonly kind: typeof GRID_ROOM_READY_MESSAGE_KIND }
  | { readonly kind: typeof GRID_ROOM_STATUS_MESSAGE_KIND; readonly status: RoomStatus }

/**
 * ハブの格子に iframe で埋め込まれているときだけ、格子へメッセージを渡す。
 * 宛先を名指さないので、渡すのは数字と知らせと状態の語だけで、会話の中身は載らない。一覧の行の様子は {@link toNamedGrid} で送る。
 */
export function toGrid(message: GridRoomMessage): void {
  if (window.parent === window) {
    return
  }
  window.parent.postMessage(message, "*")
}

/** 一覧の行の様子を、格子が要求で名乗ったオリジンへだけ渡す。 */
export function toNamedGrid(origin: GridOrigin, digest: GridRoomDigest): void {
  window.parent.postMessage({ kind: GRID_ROOM_DIGEST_MESSAGE_KIND, digest }, origin)
}

/** 親の窓から来た `http://127.0.0.1:<port>` の様子の要求なら、送り主のオリジン。ほかは `none`。 */
export function gridDigestRequestOriginOf(
  event: Pick<MessageEvent, "source" | "origin" | "data">,
): GridOrigin | "none" {
  if (window.parent === window || event.source !== window.parent) {
    return "none"
  }
  const data: unknown = event.data
  const isRequest =
    typeof data === "object" &&
    data !== null &&
    "kind" in data &&
    data.kind === GRID_DIGEST_REQUEST_MESSAGE_KIND
  return isRequest && isGridOrigin(event.origin) ? event.origin : "none"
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

/** 部屋で打ったキーから、格子へ渡すキーの知らせを組む。数字なら `digit` つき、操作なら `command` つきで `digit` を持たない。 */
export function gridKeyMessage(
  event: GridKeyEvent,
):
  | { readonly kind: typeof GRID_KEY_MESSAGE_KIND; readonly digit: number }
  | { readonly kind: typeof GRID_KEY_MESSAGE_KIND; readonly command: GridKeyCommand }
  | "none" {
  const digit = gridKeyDigit(event)
  if (digit !== "none") {
    return { kind: GRID_KEY_MESSAGE_KIND, digit }
  }
  const command = gridKeyCommand(event)
  return command === "none" ? "none" : { kind: GRID_KEY_MESSAGE_KIND, command }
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

function isGridOrigin(origin: string): origin is GridOrigin {
  return GRID_ORIGIN_PATTERN.test(origin)
}

/**
 * ⌃⌥ と数字の押し方なら数字（0〜9）を返す。ほかの押し方と IME の変換中は `none`。
 * Option を伴うと `key` は記号（⌥1 は `¡`）になるので、配列に依らない `code` で読む。
 */
function gridKeyDigit(event: GridKeyEvent): number | "none" {
  if (event.isComposing || !event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey) {
    return "none"
  }
  const match = /^(?:Digit|Numpad)(\d)$/u.exec(event.code)
  return match === null ? "none" : Number(match[1])
}

/**
 * ⌃⌥A なら答え待ちへ移る操作。ほかの押し方と IME の変換中は `none`。
 * ⌥ と英字は `key` が別の字になるので `code` で読む。
 */
function gridKeyCommand(event: GridKeyEvent): GridKeyCommand | "none" {
  if (event.isComposing || !event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey) {
    return "none"
  }
  return event.code === "KeyA" ? GRID_JUMP_AWAITING_COMMAND : "none"
}
