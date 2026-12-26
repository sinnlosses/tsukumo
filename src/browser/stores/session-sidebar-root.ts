// サイドバーの置き方の材料（窓の幅・概況の到着）を store へ流し、決まった置き方を `:root` へ書く。
// 書くのは、並べたサイドバーの幅 `--session-sidebar-room`（本文の左に空ける幅）と、会話の画面の段 `data-conversation-tier` の2つ。

import { sessionSidebarRoomOf } from "../domain/session-sidebar-placement.ts"
import { useSessionOverview } from "./session-overview.ts"
import { useSessionSidebar } from "./session-sidebar.ts"

const ROOM_VARIABLE = "--session-sidebar-room"

/** 描き始める前に1回呼ぶ。最初の描画から段が決まっているように、今の値もここで書く。 */
export function followSessionSidebar(): void {
  const { follow } = useSessionSidebar.getState()
  useSessionSidebar.subscribe(writeRoot)
  useSessionOverview.subscribe(({ overviews }) => {
    follow({ overviewsArrived: overviews !== undefined })
  })
  window.addEventListener("resize", () => {
    follow({ viewportWidth: window.innerWidth })
  })
  follow({ embedded: window.parent !== window, viewportWidth: window.innerWidth })
}

function writeRoot({ placement, tier }: ReturnType<typeof useSessionSidebar.getState>): void {
  const root = document.documentElement
  root.style.setProperty(ROOM_VARIABLE, `${String(sessionSidebarRoomOf(placement))}px`)
  root.dataset["conversationTier"] = tier
}
