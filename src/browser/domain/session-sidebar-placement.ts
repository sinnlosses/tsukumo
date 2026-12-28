// セッションのサイドバーの置き方と、残りの幅で決まる会話の画面の段（`docs/architecture/screen-design/session-sidebar.md`「置き方と段」）。
// 単位はビューポートの CSS px。

import { clamp } from "remeda"

import { HUB_LIST_WIDTH_RANGE } from "../../shared/session/gear-preference.ts"

/** 会話の画面と横に並べるビューポートの幅の下限。これより狭いと引き出しにする。 */
const BESIDE_MIN_VIEWPORT_PX = 1001

/**
 * 並べたときに会話の画面へ残る幅がこれ以下なら、ドックにする。
 * 既定の仕切り（左の列 258px・右の列 21.6%）で、本文の列が 780px を割る残りの幅の上限。
 */
const DOCK_MAX_CONVERSATION_WIDTH_PX = 1380

const DOCK_WIDTH_PX = 56

/** 会話の画面の幅の下限。これより狭いと `@media` の狭い画面の並びになる。 */
const CONVERSATION_MIN_WIDTH_PX = 761

/** サイドバーを柱に畳む段の上限。 */
const RAIL_MAX_WIDTH_PX = 1100

export type SessionSidebarWidth = {
  readonly now: number
  readonly min: number
  readonly max: number
}

/**
 * `beside` は会話の画面の左に並べる。
 * `dock` は顔だけの列を左に残す姿。`collapsed` が真なら並べられる幅で畳んだ列で、開くと `beside` に戻る。
 * 偽なら並べると会話の画面が狭くなりすぎる幅で、開いたときだけ全体を重ねる。
 * `overlay` は並べられない幅で、開いたときだけ重ねる引き出し。
 */
export type SessionSidebarPlacement =
  | { readonly kind: "beside"; readonly width: SessionSidebarWidth }
  | { readonly kind: "dock"; readonly open: boolean; readonly collapsed: boolean }
  | { readonly kind: "overlay"; readonly open: boolean }

/** サイドバーの全体を会話の画面の上に重ねて開く置き方。 */
type DrawerPlacement = Extract<SessionSidebarPlacement, { readonly kind: "dock" | "overlay" }>

export type ConversationTier = "wide" | "rail" | "phone"

export function sessionSidebarPlacementOf(input: {
  readonly viewportWidth: number
  readonly folded: boolean
  readonly drawerOpen: boolean
  /** 動かした幅。まだ動かしていなければ歯車の既定の幅。 */
  readonly width: number
}): SessionSidebarPlacement {
  if (input.viewportWidth < BESIDE_MIN_VIEWPORT_PX) {
    return { kind: "overlay", open: input.drawerOpen }
  }
  const now = Math.round(clamp(input.width, HUB_LIST_WIDTH_RANGE))
  if (input.viewportWidth - now <= DOCK_MAX_CONVERSATION_WIDTH_PX) {
    return { kind: "dock", open: input.drawerOpen, collapsed: false }
  }
  if (input.folded) {
    return { kind: "dock", open: false, collapsed: true }
  }
  // 上限は、つまみで広げる途中でドックに替わらない幅。
  const max = Math.min(
    HUB_LIST_WIDTH_RANGE.max,
    input.viewportWidth - DOCK_MAX_CONVERSATION_WIDTH_PX - 1,
  )
  return { kind: "beside", width: { now, min: HUB_LIST_WIDTH_RANGE.min, max } }
}

export function hasDrawer(placement: SessionSidebarPlacement): placement is DrawerPlacement {
  return placement.kind === "dock" || placement.kind === "overlay"
}

/** サイドバーが会話の画面の左に取る幅。 */
export function sessionSidebarRoomOf(placement: SessionSidebarPlacement): number {
  switch (placement.kind) {
    case "beside":
      return placement.width.now
    case "dock":
      return DOCK_WIDTH_PX
    case "overlay":
      return 0
  }
}

export function conversationTierOf(
  viewportWidth: number,
  placement: SessionSidebarPlacement,
): ConversationTier {
  const width = viewportWidth - sessionSidebarRoomOf(placement)
  if (width < CONVERSATION_MIN_WIDTH_PX) {
    return "phone"
  }
  return width <= RAIL_MAX_WIDTH_PX ? "rail" : "wide"
}
