// セッションのサイドバーの置き方と、残りの幅で決まる会話の画面の段。
// 決めるのは `sessionSidebarPlacementOf` と `conversationTierOf` で、ここは材料を持って、変わったときだけ組み直す。
// 窓の幅・埋め込み・概況の到着・歯車の既定の幅を流し込むのは `followSessionSidebar`。
//
// 畳んだ状態は `sessionStorage` に残す。動かした幅はどこにも残さず、開き直すと歯車の幅に戻る。

import { isDeepEqual, omit } from "remeda"
import { z } from "zod"
import { create } from "zustand"

import { BUILTIN_GEAR_PREFERENCES } from "../../shared/session/gear-preference.ts"
import {
  type ConversationTier,
  conversationTierOf,
  type SessionSidebarPlacement,
  sessionSidebarPlacementOf,
} from "../domain/session-sidebar-placement.ts"
import { sessionPreference } from "../utils/local-preference.ts"

type SessionSidebarInput = {
  readonly embedded: boolean
  readonly overviewsArrived: boolean
  readonly viewportWidth: number
  readonly defaultWidth: number
  readonly folded: boolean
  readonly drawerOpen: boolean
  /** つまみで動かして離した幅。動かしていなければ無い。 */
  readonly resizedWidth?: number
  /** つまみを離す前の幅。動かしているあいだだけある。 */
  readonly draggedWidth?: number
}

type SessionSidebarStoreState = {
  readonly input: SessionSidebarInput
  readonly placement: SessionSidebarPlacement
  readonly tier: ConversationTier
  /** 開く・畳むボタンが、描いた時点でフォーカスを受けるか。 */
  readonly focusesToggle: boolean
  readonly follow: (
    change: Partial<
      Pick<SessionSidebarInput, "embedded" | "overviewsArrived" | "viewportWidth" | "defaultWidth">
    >,
  ) => void
  /**
   * 並べられる幅では畳む・開く、引き出しの幅では引き出しを閉じる・開く。
   * `focusesToggle` は、押したボタンにフォーカスがあって、入れ替わりに出るボタンへ渡すとき真。
   */
  readonly toggle: (options?: { readonly focusesToggle: boolean }) => void
  readonly closeDrawer: () => void
  readonly dragWidth: (width: number) => void
  readonly cancelDrag: () => void
  readonly resize: (width: number) => void
  /** 動かした幅を忘れて、歯車の幅へ戻す。 */
  readonly resetWidth: () => void
}

/** E2E はこの鍵を立てて、畳んだ状態から始める。 */
const foldedPreference = sessionPreference("tsukumo-session-sidebar-folded", z.boolean(), false)

export const useSessionSidebar = create<SessionSidebarStoreState>()((set, get) => {
  const put = (input: SessionSidebarInput, focusesToggle = false): void => {
    const current = get()
    const placement = sessionSidebarPlacementOf({
      ...input,
      width: input.draggedWidth ?? input.resizedWidth ?? input.defaultWidth,
    })
    set({
      focusesToggle,
      // 引き出しでなくなった幅から戻ったときに、開いたままで出さない。
      input: { ...input, drawerOpen: input.drawerOpen && placement.kind === "overlay" },
      placement: isDeepEqual(placement, current.placement) ? current.placement : placement,
      tier: conversationTierOf(input.viewportWidth, placement),
    })
  }
  return {
    input: {
      embedded: false,
      overviewsArrived: false,
      viewportWidth: 0,
      defaultWidth: BUILTIN_GEAR_PREFERENCES.hubListWidth,
      folded: foldedPreference.load(),
      drawerOpen: false,
    },
    placement: { kind: "none" },
    tier: "wide",
    focusesToggle: false,
    follow: (change) => {
      put({ ...get().input, ...change })
    },
    toggle: ({ focusesToggle } = { focusesToggle: false }) => {
      const { input, placement } = get()
      switch (placement.kind) {
        case "none":
          return
        case "beside":
        case "folded": {
          const folded = placement.kind === "beside"
          foldedPreference.save(folded)
          put({ ...input, folded }, focusesToggle)
          return
        }
        case "overlay":
          put({ ...input, drawerOpen: !placement.open })
      }
    },
    closeDrawer: () => {
      put({ ...get().input, drawerOpen: false })
    },
    dragWidth: (width) => {
      put({ ...get().input, draggedWidth: width })
    },
    cancelDrag: () => {
      put(omit(get().input, ["draggedWidth"]))
    },
    resize: (width) => {
      put({ ...omit(get().input, ["draggedWidth"]), resizedWidth: width })
    },
    resetWidth: () => {
      put(omit(get().input, ["draggedWidth", "resizedWidth"]))
    },
  }
})
