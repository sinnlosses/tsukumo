// 本体のページの左に置くセッションのサイドバー。レジストリの全セッションの行をリポジトリの群に並べ、押した行の件を会話の画面に出す。
// 会話の画面と並べる・畳む・ドックに替える・引き出しで重ねるのどれにするかは `SessionSidebarPlacement` が決める。

import { type ReactElement, useState } from "react"

import { tildePath } from "../../../../shared/utils/tilde-path.ts"
import { roomName } from "../../../domain/room.ts"
import { TaskIntakePanel } from "../../../features/task-intake/task-intake-panel.tsx"
import { useNowWhile } from "../../../stores/clock.ts"
import { shownSlotOf, useSessionOverview } from "../../../stores/session-overview.ts"
import { useSessionSidebar } from "../../../stores/session-sidebar.ts"
import { Dialog } from "../../ui/dialog/dialog.tsx"
import { AddSessionDialog } from "./components/add-session-dialog.tsx"
import { RemoveWorktreeDialog } from "./components/remove-worktree-dialog.tsx"
import { ServerRestartDialog } from "./components/server-restart-dialog.tsx"
import { ServerStopDialog } from "./components/server-stop-dialog.tsx"
import { SessionCloseDialog } from "./components/session-close-dialog.tsx"
import { SessionDock } from "./components/session-dock.tsx"
import { SidebarFoot } from "./components/sidebar-foot.tsx"
import { SidebarGroupSection } from "./components/sidebar-group-section.tsx"
import { SidebarHead } from "./components/sidebar-head.tsx"
import { SidebarResizer } from "./components/sidebar-resizer.tsx"
import { SidebarRow } from "./components/sidebar-row.tsx"
import type { AddSessionStart } from "./domain/add-session-form.ts"
import { countsElapsed } from "./domain/session-row-view.ts"
import type { RenderSettingsEntry } from "./domain/settings-entry.ts"
import {
  overviewsInRowOrder,
  type SidebarGroup,
  sidebarGroupsOf,
  vacantRowsOf,
} from "./domain/sidebar-group.ts"
import { useServerRestart } from "./hooks/use-server-restart.ts"
import { useServerStop } from "./hooks/use-server-stop.ts"
import { type SessionClose, useSessionClose } from "./hooks/use-session-close.ts"
import { type SessionSelection, useSessionSelection } from "./hooks/use-session-selection.ts"
import { type SessionStart, useSessionStart } from "./hooks/use-session-start.ts"
import { useSidebarKey } from "./hooks/use-sidebar-key.ts"
import { useWorktreeList, useWorktreeRefresh } from "./hooks/use-worktree.ts"
import styles from "./session-sidebar.module.css"

const SIDEBAR_LABEL = "セッション"

/** 作業ツリーの操作の、いま開いているダイアログ。`path` は消す作業ツリー。 */
type OpenedDialog =
  | { readonly kind: "none" }
  | { readonly kind: "add"; readonly start: AddSessionStart }
  | { readonly kind: "remove"; readonly path: string }

export function SessionSidebar(props: {
  readonly renderSettingsEntry: RenderSettingsEntry
}): ReactElement {
  const placement = useSessionSidebar((state) => state.placement)
  const closeDrawer = useSessionSidebar((state) => state.closeDrawer)
  const arrived = useSessionOverview((state) => state.overviews !== undefined)
  const overviews = useSessionOverview((state) => state.overviews) ?? []
  const worktreeList = useWorktreeList(overviews, { enabled: arrived })
  const restorations = useSessionOverview((state) => state.restorations)
  const groups = sidebarGroupsOf({ overviews, restorations }, worktreeList)
  const selectSession = useSessionSelection()
  const close = useSessionClose()
  const sessionStart = useSessionStart(overviews, selectSession, worktreeList)
  const serverStop = useServerStop()
  const serverRestart = useServerRestart()
  const [dialog, setDialog] = useState<OpenedDialog>({ kind: "none" })
  const closeDialog = (): void => {
    setDialog({ kind: "none" })
  }
  const pathTextOf = (path: string): string =>
    worktreeList === undefined ? path : tildePath(path, worktreeList.home)
  useSidebarKey(overviewsInRowOrder(groups), selectSession)

  // 概況が届くまでは場所だけを取り、中身は描かない（件数 0 と読める行を出さず、作業ツリーも読まない）。
  const list = arrived && (
    <SessionList
      groups={groups}
      onSelect={selectSession}
      close={close}
      sessionStart={sessionStart}
      foot={
        <SidebarFoot
          serverStop={serverStop}
          serverRestart={serverRestart}
          // 引き出しのあいだの入口は帯の右端にある。
          settingsEntry={
            placement.kind !== "overlay" && props.renderSettingsEntry({ form: "foot" })
          }
        />
      }
      onAdd={(start) => {
        setDialog({ kind: "add", start })
      }}
      onRemoveWorktree={(path) => {
        setDialog({ kind: "remove", path })
      }}
    />
  )
  const dialogs = (
    <>
      <CloseConfirmation close={close} />
      {serverStop.stopping === "confirming" && (
        <ServerStopDialog onConfirm={serverStop.send} onCancel={serverStop.cancel} />
      )}
      {serverRestart.restarting.kind === "confirming" && (
        <ServerRestartDialog onConfirm={serverRestart.send} onCancel={serverRestart.cancel} />
      )}
      {dialog.kind === "add" && (
        <AddSessionDialog
          start={dialog.start}
          vacants={vacantRowsOf(groups)}
          pathTextOf={pathTextOf}
          sessionStart={sessionStart}
          onClose={closeDialog}
        />
      )}
      {dialog.kind === "remove" && (
        <RemoveWorktreeDialog
          path={dialog.path}
          pathText={pathTextOf(dialog.path)}
          onClose={closeDialog}
        />
      )}
    </>
  )

  switch (placement.kind) {
    case "beside":
      return (
        <>
          <aside className={styles["session-sidebar"]} aria-label={SIDEBAR_LABEL}>
            {list}
            <SidebarResizer width={placement.width} />
          </aside>
          {dialogs}
        </>
      )
    case "dock":
    case "overlay":
      // ドックの「＋」は全体を開かずに追加のダイアログを開くので、ドックのあいだは閉じていても描く。
      return (
        <>
          {placement.kind === "dock" && (
            <SessionDock
              arrived={arrived}
              groups={groups}
              open={placement.open}
              collapsed={placement.collapsed}
              renderSettingsEntry={props.renderSettingsEntry}
              onSelect={selectSession}
              onAdd={() => {
                setDialog({ kind: "add", start: { kind: "default" } })
              }}
            />
          )}
          <Dialog
            open={placement.open}
            ariaLabel={SIDEBAR_LABEL}
            backdrop="dim"
            placement={{ kind: "auto" }}
            onClose={closeDrawer}
            className={styles["session-drawer"]}
          >
            {placement.open && list}
          </Dialog>
          {(placement.kind === "dock" || placement.open) && dialogs}
        </>
      )
  }
}

function SessionList(props: {
  readonly groups: readonly SidebarGroup[]
  readonly onSelect: SessionSelection
  readonly close: SessionClose
  readonly sessionStart: SessionStart
  readonly foot: ReactElement
  readonly onAdd: (start: AddSessionStart) => void
  readonly onRemoveWorktree: (path: string) => void
}): ReactElement {
  const overviews = useSessionOverview((state) => state.overviews) ?? []
  const shownSlot = useSessionOverview((state) => shownSlotOf(state.shown))
  const now = useNowWhile(countsElapsed(overviews))
  const worktreeStateOf = useWorktreeRefresh(overviews)
  return (
    <div className={styles["sidebar-frame"]}>
      <SidebarHead
        overviews={overviewsInRowOrder(props.groups)}
        onSelect={props.onSelect}
        onAdd={() => {
          props.onAdd({ kind: "default" })
        }}
      />
      <div className={styles["sidebar-body"]}>
        {props.groups.map((group) => (
          <SidebarGroupSection
            key={group.key}
            group={group}
            worktreeStateOf={worktreeStateOf}
            sessionStart={props.sessionStart}
            onAdd={(path) => {
              props.onAdd({ kind: "repository", path })
            }}
            onRemoveWorktree={props.onRemoveWorktree}
            renderSession={(row) => (
              <SidebarRow
                row={row}
                name={roomName(row.overview.slot)}
                worktreeState={worktreeStateOf(row.worktree?.path)}
                selected={row.overview.slot === shownSlot}
                now={now}
                onSelect={props.onSelect}
                close={props.close}
                onRemoveWorktree={props.onRemoveWorktree}
              />
            )}
          />
        ))}
      </div>
      <TaskIntakePanel />
      {props.foot}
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
