// 畳んだサイドバー・引き出しを開くボタン。画面のナビの帯の左端に差し込む。
// 会話の画面と並べているあいだは件数もボタンもサイドバーの頭が、ドックのあいだは開くボタンをドックが持つ。

import type { ReactElement } from "react"

import { awaitingCountOf } from "../../../../domain/awaiting-session.ts"
import { useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { SidebarToggle } from "./sidebar-toggle.tsx"

export function SessionSidebarOpener(): ReactElement {
  const placement = useSessionSidebar((state) => state.placement)
  const awaiting = useSessionOverview((state) => awaitingCountOf(state.overviews ?? []))
  switch (placement.kind) {
    case "beside":
    case "dock":
      return <></>
    case "folded":
      return <SidebarToggle label="セッションの一覧を開く" awaiting={awaiting} />
    case "overlay":
      return (
        <SidebarToggle
          label="セッションの一覧を開く"
          awaiting={awaiting}
          drawerOpen={placement.open}
        />
      )
  }
}
