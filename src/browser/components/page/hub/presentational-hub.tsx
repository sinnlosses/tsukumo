import type { ReactElement } from "react"

import { Text } from "../../ui/text/text.tsx"
import { RoomCell, type RoomCellBringToFront } from "./components/room-cell/room-cell.tsx"
import type { HubRoom } from "./domain/hub-snapshot.ts"
import type { BringToFrontModel } from "./hooks/use-bring-room-to-front.ts"
import type { HubSnapshotState } from "./hooks/use-hub-snapshot.ts"
import type { HubView, HubViewModel } from "./hooks/use-hub-view.ts"
import styles from "./hub.module.css"

export type PresentationalHubProps = {
  readonly snapshot: HubSnapshotState
  readonly view: HubViewModel
  readonly bringToFront: BringToFrontModel
}

export function PresentationalHub(props: PresentationalHubProps): ReactElement {
  const { snapshot, view, bringToFront } = props
  return (
    <main className={styles.hub} data-view={view.view.kind} aria-busy={snapshot.kind === "loading"}>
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
              shown={shownOf(view.view, room)}
              bringToFront={
                snapshot.snapshot.canBringToFront && room.owner.kind === "external"
                  ? cellBringToFront(bringToFront, room.port)
                  : { kind: "none" }
              }
              onExpand={() => {
                view.onExpand(room.port)
              }}
              onCollapse={view.onCollapse}
            />
          ))}
        </div>
      )}
    </main>
  )
}

function shownOf(view: HubView, room: HubRoom): "grid" | "full" | "behind" {
  if (view.kind === "grid") {
    return "grid"
  }
  return view.port === room.port ? "full" : "behind"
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
