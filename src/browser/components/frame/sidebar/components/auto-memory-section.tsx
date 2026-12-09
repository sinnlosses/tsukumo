// サイドバーの記憶のタブの区画（記憶の概要）。区画の枠（`SidebarSection`）はサイドバーが持ち、中身は自動の記憶の機能から借りる。
// 写しの購読はここが持ち、記憶のタブを選んでいるあいだだけ付く。
// 見出しの「一覧を見る」は記憶の一覧モードを開くよう頼むだけで、一覧モードそのものは会話の画面が置く（`useAutoMemoryBoardRequest`）。

import type { ReactElement } from "react"

import { AUTO_MEMORY_LIST_OPEN_DOM_ID } from "../../../../features/auto-memory/auto-memory-list-open-dom-id.ts"
import { AutoMemoryOverview } from "../../../../features/auto-memory/auto-memory-overview.tsx"
import { AutoMemorySearchField } from "../../../../features/auto-memory/auto-memory-search-field.tsx"
import { useAutoMemoryOverviewModel } from "../../../../features/auto-memory/use-auto-memory-overview-model.ts"
import { useAutoMemoryBoardRequest } from "../../../../stores/auto-memory-board-request.ts"
import sidebarStyles from "../sidebar.module.css"
import { SidebarSection } from "./section.tsx"

export function AutoMemorySection(): ReactElement {
  const { model, rootRef } = useAutoMemoryOverviewModel()
  const openList = useAutoMemoryBoardRequest((state) => state.openList)
  const { overview } = model
  return (
    <SidebarSection
      title="記憶"
      extraClass={sidebarStyles["sidebar-block-tab"]}
      action={{
        label: "一覧を見る",
        domId: AUTO_MEMORY_LIST_OPEN_DOM_ID,
        onAction: () => {
          openList(model.query)
        },
      }}
      {...(overview.kind === "browse" || overview.kind === "search"
        ? { count: overview.count }
        : {})}
      searchField={<AutoMemorySearchField model={model} />}
    >
      <AutoMemoryOverview model={model} rootRef={rootRef} />
    </SidebarSection>
  )
}
