// ハブのページの左のサイドバー。頭・リポジトリの群ごとの行・下端（部屋の数・全部止めて終わる）・幅のつまみを並べる。

import type { ReactElement, RefObject } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { LayoutResizer } from "../../../../ui/layout-resizer/layout-resizer.tsx"
import type { HubRoom, HubSnapshot } from "../../domain/hub-snapshot.ts"
import type { HubWorktreeStates } from "../../domain/hub-worktree-state.ts"
import type { HubListWidth } from "../../hooks/use-hub-list-width.ts"
import type { HubPageModel } from "../../hooks/use-hub-page.ts"
import { HubSidebarGroup } from "./hub-sidebar-group.tsx"
import { HubSidebarHead } from "./hub-sidebar-head.tsx"
import styles from "./hub-sidebar.module.css"

export type HubSidebarProps = {
  readonly snapshot: HubSnapshot
  readonly page: HubPageModel
  readonly worktreeStates: HubWorktreeStates
  /** ハブの根。幅のつまみのドラッグの基準。 */
  readonly hubRef: RefObject<HTMLElement | null>
  readonly listWidth: HubListWidth
  /** 全面のあいだは隠す。 */
  readonly hidden: boolean
  readonly onReload: () => void
}

/** 下端の「起こした」「外」は部屋の持ち主で数える。 */
export function HubSidebar(props: HubSidebarProps): ReactElement {
  const { snapshot, listWidth } = props
  const roomByPort = new Map(snapshot.rooms.map((room) => [room.port, room]))
  const roomOf = (port: number): HubRoom | undefined => roomByPort.get(port)
  const spawnedCount = snapshot.rooms.filter((room) => room.owner.kind === "spawned").length
  return (
    <aside className={styles["hub-sidebar"]} aria-label="部屋" hidden={props.hidden}>
      <HubSidebarHead
        roomCount={snapshot.rooms.length}
        page={props.page}
        onReload={props.onReload}
      />
      <div className={styles["sidebar-body"]}>
        {snapshot.groups.map((group) => (
          <HubSidebarGroup
            key={group.heading.kind === "repository" ? group.heading.path : "other"}
            group={group}
            roomOf={roomOf}
            page={props.page}
            worktreeStates={props.worktreeStates}
          />
        ))}
      </div>
      <div className={styles["sidebar-foot"]}>
        <span className={styles["sidebar-count"]}>
          起こした {spawnedCount}・外 {snapshot.rooms.length - spawnedCount}
        </span>
        <Button
          variant="ghost"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["stop-hub"]}
          onClick={unwiredAction}
        >
          全部止めて終わる
        </Button>
      </div>
      <LayoutResizer
        orientation="vertical"
        containerRef={props.hubRef}
        ariaLabel="サイドバーの幅"
        resizes="before"
        toValue={listWidth.toValue}
        onChange={listWidth.onChange}
        onCommit={listWidth.onCommit}
        onCancel={listWidth.onCancel}
        keyboardStepPx={listWidth.stepPx}
        value={listWidth.value}
        onReset={listWidth.onReset}
        className={styles["list-resizer"]}
      />
    </aside>
  )
}

/** 押しても何も送らない。送り先は ADR 0163「後段の切り方」の段⑤でつなぐ。 */
function unwiredAction(): void {}
