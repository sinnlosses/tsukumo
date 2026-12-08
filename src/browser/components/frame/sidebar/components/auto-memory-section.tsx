// サイドバーの記憶のタブの区画（記憶の概要）。区画の枠（`SidebarSection`）はサイドバーが持ち、中身は自動の記憶の機能から借りる。
// 写しの購読はここが持ち、記憶のタブを選んでいるあいだだけ付く。

import type { ReactElement } from "react"

import { AutoMemoryOverview } from "../../../../features/auto-memory/auto-memory-overview.tsx"
import { AutoMemorySearchField } from "../../../../features/auto-memory/auto-memory-search-field.tsx"
import { useAutoMemoryOverviewModel } from "../../../../features/auto-memory/use-auto-memory-overview-model.ts"
import sidebarStyles from "../sidebar.module.css"
import { SidebarSection } from "./section.tsx"

export function AutoMemorySection(): ReactElement {
  const { model, rootRef } = useAutoMemoryOverviewModel()
  const { overview } = model
  return (
    <SidebarSection
      title="記憶"
      extraClass={sidebarStyles["sidebar-block-tab"]}
      {...(overview.kind === "browse" || overview.kind === "search"
        ? { count: overview.count }
        : {})}
      searchField={<AutoMemorySearchField model={model} />}
    >
      <AutoMemoryOverview model={model} rootRef={rootRef} />
    </SidebarSection>
  )
}
