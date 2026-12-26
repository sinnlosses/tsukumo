// 本体のページの左に置くセッションのサイドバー。レジストリの全セッションの行を加えた順に並べ、押した行の件を会話の画面に出す。
// 会話の画面と並べる・畳む・引き出しで重ねるのどれにするかは `SessionSidebarPlacement` が決める。

import type { ReactElement } from "react"

import { roomNameOfPage } from "../../../domain/room.ts"
import { useNowWhile } from "../../../stores/clock.ts"
import { shownSlotOf, useSessionOverview } from "../../../stores/session-overview.ts"
import { useSessionSidebar } from "../../../stores/session-sidebar.ts"
import { Dialog } from "../../ui/dialog/dialog.tsx"
import { SessionCloseDialog } from "./components/session-close-dialog.tsx"
import { SidebarHead } from "./components/sidebar-head.tsx"
import { SidebarResizer } from "./components/sidebar-resizer.tsx"
import { SidebarRow } from "./components/sidebar-row.tsx"
import { countsElapsed } from "./domain/session-row-view.ts"
import { type SessionClose, useSessionClose } from "./hooks/use-session-close.ts"
import { type SessionSelection, useSessionSelection } from "./hooks/use-session-selection.ts"
import { useSidebarKey } from "./hooks/use-sidebar-key.ts"
import styles from "./session-sidebar.module.css"

const SIDEBAR_LABEL = "セッション"

export function SessionSidebar(): ReactElement {
  const placement = useSessionSidebar((state) => state.placement)
  const closeDrawer = useSessionSidebar((state) => state.closeDrawer)
  const selectSession = useSessionSelection()
  const close = useSessionClose()
  useSidebarKey(selectSession)

  switch (placement.kind) {
    case "none":
    case "folded":
      return <></>
    case "beside":
      return (
        <>
          <aside className={styles["session-sidebar"]} aria-label={SIDEBAR_LABEL}>
            <SessionList onSelect={selectSession} close={close} />
            <SidebarResizer width={placement.width} />
          </aside>
          <CloseConfirmation close={close} />
        </>
      )
    case "overlay":
      return (
        <>
          <Dialog
            open={placement.open}
            ariaLabel={SIDEBAR_LABEL}
            backdrop="dim"
            placement={{ kind: "auto" }}
            onClose={closeDrawer}
            className={styles["session-drawer"]}
          >
            {placement.open && <SessionList onSelect={selectSession} close={close} />}
          </Dialog>
          {placement.open && <CloseConfirmation close={close} />}
        </>
      )
  }
}

function SessionList(props: {
  readonly onSelect: SessionSelection
  readonly close: SessionClose
}): ReactElement {
  const overviews = useSessionOverview((state) => state.overviews) ?? []
  const shownSlot = useSessionOverview((state) => shownSlotOf(state.shown))
  const now = useNowWhile(countsElapsed(overviews))
  const name = roomNameOfPage(window.location)
  return (
    <div className={styles["sidebar-frame"]}>
      <SidebarHead onSelect={props.onSelect} />
      <div className={styles["sidebar-body"]}>
        <ul className={styles["sidebar-rows"]}>
          {overviews.map((overview) => (
            <li key={overview.slot}>
              <SidebarRow
                overview={overview}
                name={name}
                selected={overview.slot === shownSlot}
                now={now}
                onSelect={props.onSelect}
                close={props.close}
              />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** 確認を待つあいだに、ほかのタブが閉じて行が無くなったら出さない。 */
function CloseConfirmation(props: { readonly close: SessionClose }): ReactElement {
  const { closing, send, cancel } = props.close
  const overview = useSessionOverview((state) =>
    closing.kind === "confirming"
      ? state.overviews?.find(({ slot }) => slot === closing.slot)
      : undefined,
  )
  if (overview === undefined) {
    return <></>
  }
  return (
    <SessionCloseDialog
      overview={overview}
      onConfirm={() => {
        send(overview.slot)
      }}
      onCancel={cancel}
    />
  )
}
