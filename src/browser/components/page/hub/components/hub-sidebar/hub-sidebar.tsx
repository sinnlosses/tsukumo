// ハブのページの左のサイドバー。頭・リポジトリの群ごとの行・下端（部屋の数・全部止めて終わる）・幅のつまみを並べる。

import type { ReactElement, RefObject } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { LayoutResizer } from "../../../../ui/layout-resizer/layout-resizer.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { HubRoom, HubSnapshot } from "../../domain/hub-snapshot.ts"
import type { HubWorktreeStates } from "../../domain/hub-worktree-state.ts"
import type { HubListWidth } from "../../hooks/use-hub-list-width.ts"
import type { HubOperationModel, StopAllState } from "../../hooks/use-hub-operation.ts"
import type { HubPageModel } from "../../hooks/use-hub-page.ts"
import { HubSidebarGroup } from "./hub-sidebar-group.tsx"
import { HubSidebarHead } from "./hub-sidebar-head.tsx"
import styles from "./hub-sidebar.module.css"

export type HubSidebarProps = {
  readonly snapshot: HubSnapshot
  readonly page: HubPageModel
  readonly operations: HubOperationModel
  readonly worktreeStates: HubWorktreeStates
  /** ハブの根。幅のつまみのドラッグの基準。 */
  readonly hubRef: RefObject<HTMLElement | null>
  readonly listWidth: HubListWidth
  /** 全面のあいだは隠す。 */
  readonly hidden: boolean
  readonly onReload: () => void
}

/** 下端の「起こした」「外」は部屋の持ち主で数える。止めたあとは「全部止めて終わる」を押せないままにする。 */
export function HubSidebar(props: HubSidebarProps): ReactElement {
  const { snapshot, listWidth, operations } = props
  const roomByPort = new Map(snapshot.rooms.map((room) => [room.port, room]))
  const roomOf = (port: number): HubRoom | undefined => roomByPort.get(port)
  const spawnedCount = snapshot.rooms.filter((room) => room.owner.kind === "spawned").length
  const stopAllResult = stopAllResultOf(operations.stopAll)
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
            canBringToFront={snapshot.canBringToFront}
            page={props.page}
            operations={operations}
            worktreeStates={props.worktreeStates}
          />
        ))}
      </div>
      <div className={styles["sidebar-foot"]}>
        <span className={styles["sidebar-count"]}>
          起こした {spawnedCount}・外 {snapshot.rooms.length - spawnedCount}
        </span>
        {stopAllResult.text !== "" && (
          <span className={styles["stop-hub-result"]} role="status">
            <Text
              element="span"
              size="inherit"
              tone={stopAllResult.tone}
              weight="inherit"
              className=""
            >
              {stopAllResult.text}
            </Text>
          </span>
        )}
        <Button
          variant="ghost"
          size="label"
          pressed="none"
          disabled={operations.stopAll.kind === "sending" || operations.stopAll.kind === "stopped"}
          disclosure={{ kind: "dialog" }}
          className={styles["stop-hub"]}
          onClick={() => {
            props.page.onInput({ kind: "dialog", dialog: { kind: "stop-all" } })
          }}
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

function stopAllResultOf(state: StopAllState): {
  readonly text: string
  readonly tone: "ink-soft" | "state-ng"
} {
  switch (state.kind) {
    case "idle":
    case "sending":
      return { text: "", tone: "ink-soft" }
    case "stopped":
      return { text: "止めた。このタブは閉じてよい", tone: "ink-soft" }
    case "refused":
      return { text: `止められなかった: ${state.text}`, tone: "state-ng" }
  }
}
