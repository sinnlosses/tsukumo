// セッションのサイドバーの置き方と、残りの幅で決まる会話の画面の段（`docs/architecture/screen-design/session-sidebar.md`「置き方と段」）。
// 単位はビューポートの CSS px。

import { HUB_LIST_WIDTH_RANGE } from "../../shared/session/gear-preference.ts"

/** 会話の画面と横に並べるビューポートの幅の下限。これより狭いと引き出しにする。 */
const BESIDE_MIN_VIEWPORT_PX = 1001

/** 並べたときに会話の画面へ残す幅の下限。760px 以下は `@media` の狭い画面の並びになる。 */
const CONVERSATION_MIN_WIDTH_PX = 761

/** サイドバーを柱に畳む段の上限。 */
const RAIL_MAX_WIDTH_PX = 1100

export type SessionSidebarWidth = {
  readonly now: number
  readonly min: number
  readonly max: number
}

/**
 * `none` は格子の iframe の中と、概況が届く前。`beside` は会話の画面の左に並べ、`folded` は並べられる幅で畳んだ姿。
 * `overlay` は並べられない幅で、開いたときだけ重ねる引き出し。
 */
export type SessionSidebarPlacement =
  | { readonly kind: "none" }
  | { readonly kind: "beside"; readonly width: SessionSidebarWidth }
  | { readonly kind: "folded" }
  | { readonly kind: "overlay"; readonly open: boolean }

export type ConversationTier = "wide" | "rail" | "phone"

export function sessionSidebarPlacementOf(input: {
  readonly embedded: boolean
  readonly overviewsArrived: boolean
  readonly viewportWidth: number
  readonly folded: boolean
  readonly drawerOpen: boolean
  /** 動かした幅。まだ動かしていなければ歯車の既定の幅。 */
  readonly width: number
}): SessionSidebarPlacement {
  if (input.embedded || !input.overviewsArrived) {
    return { kind: "none" }
  }
  if (input.viewportWidth < BESIDE_MIN_VIEWPORT_PX) {
    return { kind: "overlay", open: input.drawerOpen }
  }
  return input.folded
    ? { kind: "folded" }
    : { kind: "beside", width: sessionSidebarWidthOf(input.viewportWidth, input.width) }
}

/** 並べたサイドバーが会話の画面の左に取る幅。 */
export function sessionSidebarRoomOf(placement: SessionSidebarPlacement): number {
  return placement.kind === "beside" ? placement.width.now : 0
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

/** 望みの幅を可動域に収めた幅と、可動域の下限・上限。 */
function sessionSidebarWidthOf(viewportWidth: number, wanted: number): SessionSidebarWidth {
  const { min } = HUB_LIST_WIDTH_RANGE
  const max = Math.max(
    min,
    Math.min(HUB_LIST_WIDTH_RANGE.max, viewportWidth - CONVERSATION_MIN_WIDTH_PX),
  )
  return { now: Math.round(Math.min(max, Math.max(min, wanted))), min, max }
}
