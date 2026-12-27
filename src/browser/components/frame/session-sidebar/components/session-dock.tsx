// セッションのドック。並べると会話の画面が狭くなりすぎる窓で、セッションのサイドバーの代わりに左端へ置き、セッションごとの顔を縦に並べる。
// 顔を押すとその件を選び、上の開くボタンでサイドバーの全体を会話の画面の上に重ねて開く。

import type { ReactElement } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import { roomName } from "../../../../domain/room.ts"
import { shownSlotOf, useSessionOverview } from "../../../../stores/session-overview.ts"
import { Button } from "../../../ui/button/button.tsx"
import { RowButton } from "../../../ui/row-button/row-button.tsx"
import { CharacterFace } from "../../character-face.tsx"
import { sessionFaceViewOf } from "../domain/session-row-view.ts"
import type { SessionSelection } from "../hooks/use-session-selection.ts"
import styles from "./session-dock.module.css"
import { SidebarToggle } from "./sidebar-toggle.tsx"

const ADD_LABEL = "セッションを追加"

export function SessionDock(props: {
  /** 概況が届いたか。届くまでは顔も「＋」も描かない。 */
  readonly arrived: boolean
  /** 画面の行の並びの順。 */
  readonly overviews: readonly SessionOverview[]
  /** サイドバーの全体を重ねて開いているか。 */
  readonly open: boolean
  readonly onSelect: SessionSelection
  /** 「セッションを追加」のダイアログを開く。 */
  readonly onAdd: () => void
}): ReactElement {
  const shownSlot = useSessionOverview((state) => shownSlotOf(state.shown))
  return (
    <aside className={styles["session-dock"]} aria-label="セッション">
      <div className={styles["dock-head"]}>
        <SidebarToggle label="セッションの一覧を開く" awaiting={0} drawerOpen={props.open} />
      </div>
      {props.arrived && (
        <div className={styles["dock-body"]}>
          <ul className={styles["dock-faces"]}>
            {props.overviews.map((overview) => (
              <li key={overview.slot}>
                <DockFace
                  overview={overview}
                  selected={overview.slot === shownSlot}
                  onSelect={props.onSelect}
                />
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            ariaLabel={ADD_LABEL}
            title={ADD_LABEL}
            className={styles["add-session"]}
            onClick={props.onAdd}
          >
            ＋
          </Button>
        </div>
      )}
    </aside>
  )
}

function DockFace(props: {
  readonly overview: SessionOverview
  readonly selected: boolean
  readonly onSelect: SessionSelection
}): ReactElement {
  const { slot } = props.overview
  const view = sessionFaceViewOf(props.overview, { selected: props.selected })
  const name = roomName(slot)
  const awaiting = view.status === "awaiting-answer"
  return (
    <RowButton
      hover="self"
      className={styles["dock-face"]}
      pressed={view.opened}
      ariaLabel={awaiting ? `${name}（${ROOM_STATUS_MARKS["awaiting-answer"].label}）` : name}
      title={name}
      onClick={() => {
        props.onSelect({ slot, arrival: "composer" })
      }}
    >
      <CharacterFace url={view.face.url} alt={view.face.alt} className={styles["face-image"]} />
      <span className={styles["face-number"]} aria-hidden="true">
        {view.number}
      </span>
      {awaiting && <span className={styles["awaiting-dot"]} aria-hidden="true" />}
    </RowButton>
  )
}
