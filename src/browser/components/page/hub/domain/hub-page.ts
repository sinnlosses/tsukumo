// ハブのページだけが持つ状態（表示・部屋の状態の語と未読・様子・キーの中継・フォーカスの求め）と、入力を畳み込む reducer。
// 部屋は port で指す（番号は部屋の増減でずれる）。

import type { RoomStatus } from "../../../../../shared/session/conversation-moment.ts"
import type { GridRoomDigest } from "../../../../lib/grid-key.ts"
import type { HubDialog } from "./hub-dialog.ts"
import { type HubView, type HubViewInput, nextView, settleView } from "./hub-view.ts"

/** ブラウザの覚え `tsukumo-hub-room-statuses` の port ごとの値と同じ形。 */
export type RoomStatusEntry = {
  readonly status: RoomStatus
  /** 開いていないあいだに作業中・答え待ちから完了・止めたへ替わり、まだ開いていない。 */
  readonly endedWhileCollapsed: boolean
}

/** 遷移のたびに新しい値を置く。外への適用（iframe のフォーカスと開いた知らせ）はこの値の同一性で起こす。 */
export type HubFocusRequest =
  | { readonly to: "none" }
  | { readonly to: "grid" }
  | { readonly to: "room"; readonly port: number }

export type HubPageState = {
  readonly view: HubView | "unset"
  /** 状態の語か未読が替わったときだけ新しい Map にする。 */
  readonly statuses: ReadonlyMap<number, RoomStatusEntry>
  /** 会話の中身を含むので、メモリにだけ持つ。 */
  readonly digests: ReadonlyMap<number, GridRoomDigest>
  readonly keyReady: ReadonlySet<number>
  /** 吹き出しの「続き」で開いた部屋の port と、開いたときのセリフ。会話の中身を含むので、メモリにだけ持つ。 */
  readonly openedSpeeches: ReadonlyMap<number, string>
  readonly focus: HubFocusRequest
  /** 開いているあいだ、ハブのキーを読まず、版の見張りも待つ。ブラウザの覚えには書かない。 */
  readonly dialog: HubDialog
}

export type HubPageInput =
  | HubViewInput
  | { readonly kind: "dialog"; readonly dialog: HubDialog }
  | { readonly kind: "digit"; readonly digit: number }
  | { readonly kind: "jump-awaiting" }
  | { readonly kind: "room-ready"; readonly port: number }
  | { readonly kind: "room-status"; readonly port: number; readonly status: RoomStatus }
  | { readonly kind: "room-digest"; readonly port: number; readonly digest: GridRoomDigest }
  | {
      readonly kind: "speech-expanded"
      readonly port: number
      readonly speech: string
      readonly expanded: boolean
    }

export const HUB_PAGE_TITLE = "tsukumo-hub"

/** その部屋を開いていないあいだにこの語から `ENDED_ROOM_STATUSES` の語へ替わった部屋だけ、終わった語を出す。 */
const OPEN_ROOM_STATUSES: ReadonlySet<RoomStatus> = new Set(["awaiting-answer", "working"])

/** その部屋を開いていないあいだに替わったときだけ出し、開いたら外す語。 */
const ENDED_ROOM_STATUSES: ReadonlySet<RoomStatus> = new Set(["done", "stopped"])

const NO_STATUS: RoomStatusEntry = { status: "none", endedWhileCollapsed: false }

/** 覚えた表示が開いた表示なら、その部屋を既読にして始める。 */
export function initialHubPage(
  view: HubView | "unset",
  statuses: ReadonlyMap<number, RoomStatusEntry>,
): HubPageState {
  return {
    view,
    statuses:
      view !== "unset" && view.view !== "grid" ? acknowledged(statuses, view.room) : statuses,
    digests: new Map(),
    keyReady: new Set(),
    openedSpeeches: new Map(),
    focus: { to: "none" },
    dialog: { kind: "none" },
  }
}

/** 部屋が0件のあいだは表示の入力を捨て、部屋からの知らせだけを畳み込む。 */
export function reduceHubPage(
  state: HubPageState,
  input: HubPageInput,
  ports: readonly number[],
): HubPageState {
  const settled = settleView(state.view, ports)
  switch (input.kind) {
    case "dialog":
      return { ...state, dialog: input.dialog }
    case "room-ready":
      return state.keyReady.has(input.port)
        ? state
        : { ...state, keyReady: new Set([...state.keyReady, input.port]) }
    case "room-status":
      return receiveRoomStatus(state, settled, input.port, input.status)
    case "room-digest":
      return {
        ...state,
        digests: new Map(state.digests).set(input.port, input.digest),
        openedSpeeches: foldedOnChange(state.openedSpeeches, input.port, input.digest),
      }
    case "speech-expanded": {
      const openedSpeeches = new Map(state.openedSpeeches)
      if (input.expanded) {
        openedSpeeches.set(input.port, input.speech)
      } else {
        openedSpeeches.delete(input.port)
      }
      return { ...state, openedSpeeches }
    }
    case "digit": {
      if (input.digit === 0) {
        return moveView(state, settled, { kind: "close" }, ports)
      }
      const port = ports[input.digit - 1]
      return port === undefined ? state : moveView(state, settled, { kind: "open", port }, ports)
    }
    case "jump-awaiting": {
      if (settled === "no-room") {
        return state
      }
      const port = nextAwaitingPort(ports, settled.room, state.statuses)
      return port === "none" ? state : moveView(state, settled, { kind: "jump", port }, ports)
    }
    default:
      return moveView(state, settled, input, ports)
  }
}

/** 行に出す状態の語。完了・止めたは開いていないあいだに替わったときだけ出す。 */
export function shownRoomStatus(entry?: RoomStatusEntry): Exclude<RoomStatus, "none"> | "hidden" {
  if (entry === undefined || entry.status === "none") {
    return "hidden"
  }
  return ENDED_ROOM_STATUSES.has(entry.status) && !entry.endedWhileCollapsed
    ? "hidden"
    : entry.status
}

/** 並びにある部屋のうち答え待ちの数。覚えた語が並びに無い部屋のものでも数えない。 */
export function awaitingCount(
  ports: readonly number[],
  statuses: ReadonlyMap<number, RoomStatusEntry>,
): number {
  return ports.filter((port) => statuses.get(port)?.status === "awaiting-answer").length
}

/** 「全部止めて終わる」の確認の文。止まる部屋の数と、そのうち部屋から届いた語が作業中・答え待ちの数。 */
export function stopAllMessage(
  stopPorts: readonly number[],
  statuses: ReadonlyMap<number, RoomStatusEntry>,
): string {
  if (stopPorts.length === 0) {
    return "ハブが起こした部屋は無い。ハブだけを終える（ハブの外で起こした部屋は止めない）。"
  }
  const busy = stopPorts.filter((port) =>
    OPEN_ROOM_STATUSES.has(statuses.get(port)?.status ?? "none"),
  ).length
  return `ハブが起こした部屋 ${String(stopPorts.length)} 個を止めて、ハブを終える。そのうち作業中・答え待ちは ${String(busy)} 個。`
}

/** 答え待ちがあればタブの題の前に「? n · 」を付ける。 */
export function hubTabTitle(awaiting: number): string {
  return awaiting === 0 ? HUB_PAGE_TITLE : `? ${String(awaiting)} · ${HUB_PAGE_TITLE}`
}

/**
 * 並びの順で `room` の次の答え待ちの部屋。最後の次は最初へ戻る。
 * 答え待ちが `room` だけならその port、無ければ `none`。
 */
function nextAwaitingPort(
  ports: readonly number[],
  room: number,
  statuses: ReadonlyMap<number, RoomStatusEntry>,
): number | "none" {
  const start = ports.indexOf(room)
  for (let step = 1; step <= ports.length; step++) {
    const port = ports[(start + step) % ports.length]
    if (port !== undefined && statuses.get(port)?.status === "awaiting-answer") {
      return port
    }
  }
  return "none"
}

/** 表示が変わったら、開いた部屋を既読にし、中継の整った部屋ならフォーカスをその部屋へ、ほかは格子のページへ求める。 */
function moveView(
  state: HubPageState,
  settled: HubView | "no-room",
  input: HubViewInput,
  ports: readonly number[],
): HubPageState {
  if (settled === "no-room") {
    return state
  }
  const next = nextView(settled, input, ports)
  if (next === settled) {
    return state
  }
  const open = next.view !== "grid"
  return {
    ...state,
    view: next,
    statuses: open ? acknowledged(state.statuses, next.room) : state.statuses,
    focus: open && state.keyReady.has(next.room) ? { to: "room", port: next.room } : { to: "grid" },
  }
}

/** 同じ語が届き直しても何も変えない（部屋の読み直しで未読を消さない）。 */
function receiveRoomStatus(
  state: HubPageState,
  settled: HubView | "no-room",
  port: number,
  status: RoomStatus,
): HubPageState {
  const previous = state.statuses.get(port) ?? NO_STATUS
  if (previous.status === status) {
    return state
  }
  const isOpen = settled !== "no-room" && settled.view !== "grid" && settled.room === port
  const entry: RoomStatusEntry = {
    status,
    endedWhileCollapsed:
      !isOpen && OPEN_ROOM_STATUSES.has(previous.status) && ENDED_ROOM_STATUSES.has(status),
  }
  return { ...state, statuses: new Map(state.statuses).set(port, entry) }
}

/** 開いた部屋のセリフが替わったら畳む。同じセリフが届き直しても開いたまま。 */
function foldedOnChange(
  opened: ReadonlyMap<number, string>,
  port: number,
  digest: GridRoomDigest,
): ReadonlyMap<number, string> {
  const speech = opened.get(port)
  if (speech === undefined || speech === digest.latestSpeech) {
    return opened
  }
  const next = new Map(opened)
  next.delete(port)
  return next
}

function acknowledged(
  statuses: ReadonlyMap<number, RoomStatusEntry>,
  port: number,
): ReadonlyMap<number, RoomStatusEntry> {
  const entry = statuses.get(port)
  return entry?.endedWhileCollapsed === true
    ? new Map(statuses).set(port, { ...entry, endedWhileCollapsed: false })
    : statuses
}
