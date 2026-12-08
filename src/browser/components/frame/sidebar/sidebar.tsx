// サイドバー本体。独立した2つの塊（タスク一覧・下端の帯）を並べる。
// どちらかの中身が空・不明でも、残りは表示を続ける（それぞれ自分の分だけ見る）。
// 起動先に `.beads` が無い（`tasks.kind === "no-beads"`）ときは、タスクの節ごと出さない。
//
// 下端の帯はモデル・effort・許可モードの操作子と、コンテキストの使用量・プラン使用量の目盛り（`SidebarFooter`）。
// 区画ではないので見出しを名乗らず、`SidebarSection` の枠も借りない。
// サイドバーの左右いっぱいに広がり、上端の罫線と一段沈んだ地で、伸び縮みするタスクの区画と切り分ける。

// 雑談中は4段に差し替える: 上からプロフィール・最近の話題・覚えていること・下端の帯。
// 差し替えを決めるのは `<Layout>` ではなくここで、どちらの形もサイドバーの中に閉じる。

// 仕事中は頭にタブの列を置く。並びはタスク（`.beads` があるとき）・地図（読める、または読めない理由があるとき）・記憶（常に）。
// タスクの区画はほかのタブのあいだも付けたまま隠し、探す欄と開いた段を保つ。地図と記憶の中身は選んでいるときだけ付ける。

import type { ReactElement } from "react"

import { ArchitectureMapPanel } from "../../../features/architecture-map/architecture-map-panel.tsx"
import {
  useArchitectureMapSelection,
  type SidebarTab,
} from "../../../features/architecture-map/architecture-map-selection.ts"
import {
  useArchitectureMapOverview,
  useMarkMapViewed,
} from "../../../features/architecture-map/use-architecture-map.ts"
import { useSession } from "../../../stores/session.ts"
import { TabList } from "../../ui/tab-list/tab-list.tsx"
import { AutoMemorySection } from "./components/auto-memory-section.tsx"
import { PersonaMemorySection } from "./components/persona-memory-section.tsx"
import { ProfileCard } from "./components/profile-card.tsx"
import { RecentTopicSection } from "./components/recent-topic-section.tsx"
import { SidebarFooter } from "./components/sidebar-footer.tsx"
import { TaskSection } from "./components/task-section.tsx"
import styles from "./sidebar.module.css"

export function Sidebar(): ReactElement {
  const chatMode = useSession((session) => session.state.chatMode)
  const noBeads = useSession((session) => session.state.tasks.kind === "no-beads")
  const mapResponse = useArchitectureMapOverview()
  return (
    <>
      {chatMode && (
        <>
          <ProfileCard />
          {/* 2段目と3段目はまとめて1つの入れ物で転がす（札と下端の帯は伸び縮みしない）。 */}
          <div className={styles["sidebar-chat-body"]}>
            <RecentTopicSection />
            <PersonaMemorySection />
          </div>
        </>
      )}
      {!chatMode && (
        <WorkBody
          noBeads={noBeads}
          hasMapTab={mapResponse.kind === "ready" || mapResponse.kind === "unreadable"}
        />
      )}
      <SidebarFooter />
    </>
  )
}

const TAB_PANEL_ID = "sidebar-tab-panel"

const TAB_LABEL = { tasks: "タスク", map: "地図", memory: "記憶" } satisfies Record<
  SidebarTab,
  string
>

function MapTabEndContent(props: { readonly count: number }): ReactElement {
  return (
    <span className={styles["sidebar-tab-point"]} data-testid="sidebar-map-tab-point">
      <span className={styles["sidebar-tab-point-dot"]} aria-hidden="true" />
      <span>{props.count}</span>
    </span>
  )
}

function WorkBody(props: { readonly noBeads: boolean; readonly hasMapTab: boolean }): ReactElement {
  const chosen = useArchitectureMapSelection((state) => state.sidebarTab)
  const chooseSidebarTab = useArchitectureMapSelection((state) => state.chooseSidebarTab)
  const unseenPointCount = useArchitectureMapSelection((state) => state.unseenPointCount)
  const markViewed = useMarkMapViewed()
  const shown: readonly SidebarTab[] = [
    ...(props.noBeads ? [] : (["tasks"] as const)),
    ...(props.hasMapTab ? (["map"] as const) : []),
    "memory",
  ]
  const tab = shown.includes(chosen) ? chosen : (shown[0] ?? "memory")
  // 地図のタブから離れたとき、広げた地図も開いていなければ基準を進める
  const chooseTab = (next: SidebarTab) => {
    chooseSidebarTab(next)
    if (tab === "map" && next !== "map" && !useArchitectureMapSelection.getState().expanded) {
      markViewed()
    }
  }
  const tabs = shown.map((value) => ({
    value,
    label: TAB_LABEL[value],
    id: `sidebar-tab-${value}`,
    ...(value === "map" && tab !== "map" && unseenPointCount > 0
      ? { endContent: <MapTabEndContent count={unseenPointCount} /> }
      : {}),
  }))
  return (
    <>
      <div className={styles["sidebar-tabs"]}>
        <TabList
          label="サイドバー"
          value={tab}
          tabs={tabs}
          panelId={TAB_PANEL_ID}
          onChange={chooseTab}
        />
      </div>
      <div
        id={TAB_PANEL_ID}
        role="tabpanel"
        aria-labelledby={`sidebar-tab-${tab}`}
        className={styles["sidebar-tab-panel"]}
      >
        {!props.noBeads && (
          <div className={styles["sidebar-tab-tasks"]} hidden={tab !== "tasks"}>
            <TaskSection />
          </div>
        )}
        {tab === "map" && (
          <div className={styles["sidebar-tab-map"]}>
            <ArchitectureMapPanel />
          </div>
        )}
        {tab === "memory" && (
          <div className={styles["sidebar-tab-memory"]}>
            <AutoMemorySection />
          </div>
        )}
      </div>
    </>
  )
}
