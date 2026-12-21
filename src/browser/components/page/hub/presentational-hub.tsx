import type { ReactElement, RefObject } from "react"

import { Text } from "../../ui/text/text.tsx"
import { HubDialogHost } from "./components/hub-dialog/hub-dialog.tsx"
import { HubSidebar } from "./components/hub-sidebar/hub-sidebar.tsx"
import { RoomCell, type RoomCellBringToFront } from "./components/room-cell/room-cell.tsx"
import type { HubRoom } from "./domain/hub-snapshot.ts"
import type { HubView } from "./domain/hub-view.ts"
import type { HubWorktreeStates } from "./domain/hub-worktree-state.ts"
import type { BringToFrontModel } from "./hooks/use-bring-room-to-front.ts"
import type { HubListWidth } from "./hooks/use-hub-list-width.ts"
import type { HubOperationModel } from "./hooks/use-hub-operation.ts"
import type { HubPageModel } from "./hooks/use-hub-page.ts"
import type { HubSnapshotModel } from "./hooks/use-hub-snapshot.ts"
import styles from "./hub.module.css"

export type PresentationalHubProps = {
  /** ハブの根。幅のつまみがドラッグの基準にし、ドラッグ中はここへ幅を書く。 */
  readonly hubRef: RefObject<HTMLElement | null>
  readonly snapshot: HubSnapshotModel
  readonly page: HubPageModel
  readonly operations: HubOperationModel
  readonly worktreeStates: HubWorktreeStates
  readonly listWidth: HubListWidth
  readonly bringToFront: BringToFrontModel
}

export function PresentationalHub(props: PresentationalHubProps): ReactElement {
  // `ref` に渡す値は props から取り出して渡す。React Compiler は `props.hubRef` を `ref` に渡すと props の全体を ref と見なし、ほかの欄を描画中に読むのを拒む。
  const {
    hubRef,
    snapshot: snapshotModel,
    page,
    operations,
    worktreeStates,
    listWidth,
    bringToFront,
  } = props
  const { state: snapshot, onReload } = snapshotModel
  const viewKind = page.view === "no-room" ? "grid" : page.view.view
  return (
    <main
      ref={hubRef}
      className={styles.hub}
      style={listWidth.style}
      data-view={viewKind}
      aria-busy={snapshot.kind === "loading"}
    >
      {snapshot.kind === "ready" && (
        <HubSidebar
          snapshot={snapshot.snapshot}
          page={page}
          operations={operations}
          worktreeStates={worktreeStates}
          hubRef={hubRef}
          listWidth={listWidth}
          hidden={viewKind === "full"}
          onReload={onReload}
        />
      )}
      <div className={styles["hub-stage"]}>
        {snapshot.kind === "failed" && (
          <Text
            element="p"
            size="body"
            tone="state-ng"
            weight="normal"
            className={styles["hub-note"]}
          >
            {snapshot.reason}
          </Text>
        )}
        {snapshot.kind === "ready" && snapshot.snapshot.rooms.length === 0 && (
          <Text
            element="p"
            size="body"
            tone="ink-quiet"
            weight="normal"
            className={styles["hub-note"]}
          >
            並べる部屋が無い（所在を書いた動いている tsukumo が見つからなかった）
          </Text>
        )}
        {snapshot.kind === "ready" && (
          <div className={styles["room-grid"]}>
            {snapshot.snapshot.rooms.map((room) => (
              <RoomCell
                key={room.port}
                room={room}
                shown={shownOf(page.view, room)}
                bringToFront={
                  snapshot.snapshot.canBringToFront && room.owner.kind === "external"
                    ? cellBringToFront(bringToFront, room.port)
                    : { kind: "none" }
                }
                frameRef={page.frameRef(room.port)}
                onOpen={() => {
                  page.onInput({ kind: "cell-open", port: room.port })
                }}
                onExpand={() => {
                  page.onInput({ kind: "expand" })
                }}
                onCollapse={() => {
                  page.onInput({ kind: "collapse" })
                }}
              />
            ))}
          </div>
        )}
      </div>
      {snapshot.kind === "ready" && (
        <HubDialogHost snapshot={snapshot.snapshot} page={page} operations={operations} />
      )}
    </main>
  )
}

function shownOf(view: HubView | "no-room", room: HubRoom): "grid" | "list" | "full" | "behind" {
  if (view === "no-room" || view.view === "grid") {
    return "grid"
  }
  return view.room === room.port ? view.view : "behind"
}

function cellBringToFront(model: BringToFrontModel, port: number): RoomCellBringToFront {
  const { state } = model
  const pressed = state.kind !== "idle" && state.port === port
  return {
    kind: "shown",
    sending: pressed && state.kind === "sending",
    ...(pressed && state.kind === "failed" ? { reason: state.reason } : {}),
    onBring: () => {
      model.onBring(port)
    },
  }
}
