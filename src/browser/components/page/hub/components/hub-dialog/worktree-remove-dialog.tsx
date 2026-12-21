// 作業ツリーを消す前の検査の表と、消したあとの知らせのダイアログ。
// 消さない印のある検査の結果では押すボタンを止め、消しているあいだはキャンセルも止めて閉じない。

import type { ReactElement } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { Dialog } from "../../../../ui/dialog/dialog.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { RoomStatusEntry } from "../../domain/hub-page.ts"
import type { HubWorktreeRef } from "../../domain/hub-snapshot.ts"
import { removalCheckRows, type WorktreeRemoval } from "../../domain/worktree-removal.ts"
import { useWorktreeRemoval } from "../../hooks/use-worktree-removal.ts"
import styles from "./hub-dialog.module.css"
import { WorktreeCheckTable } from "./worktree-check-table.tsx"

export function WorktreeRemoveDialog(props: {
  readonly worktree: HubWorktreeRef
  readonly statuses: ReadonlyMap<number, RoomStatusEntry>
  readonly onClose: () => void
  readonly onAccepted: () => Promise<void>
}): ReactElement {
  const { worktree } = props
  const model = useWorktreeRemoval(worktree.path, props)
  const { state } = model
  const title =
    state.kind === "removed"
      ? `作業ツリー ${worktree.name} を消した`
      : `作業ツリー ${worktree.name} を削除`
  const rows = removalCheckRows(state, props.statuses)
  const alert = alertOf(state)
  const notice = noticeOf(state)
  return (
    <Dialog
      open={true}
      ariaLabel={title}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={model.onClose}
      className={styles["hub-dialog"]}
    >
      <Surface tone="surface" space="none" radius="lg" shadow="none" className={styles["surface"]}>
        <div className={styles.head}>
          <Text element="h2" size="heading" tone="inherit" weight="semibold" className="">
            {title}
          </Text>
          <Text element="p" size="inherit" tone="ink-soft" weight="inherit" className="">
            {worktree.place}
          </Text>
        </div>
        <div className={styles.body}>
          {rows.length > 0 && <WorktreeCheckTable rows={rows} />}
          {alert !== "" && (
            <p className={styles.alert} role="alert">
              {alert}
            </p>
          )}
          {notice !== "" && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}
        </div>
        <div className={styles.actions}>
          <Button
            variant="secondary"
            size="secondary"
            pressed="none"
            disabled={state.kind === "removing"}
            disclosure={{ kind: "none" }}
            hasAutoFocus={true}
            className={styles["action"]}
            onClick={model.onClose}
          >
            {state.kind === "removed" ? "閉じる" : "キャンセル"}
          </Button>
          {state.kind !== "removed" && (
            <Button
              variant="destructive"
              size="secondary"
              pressed="none"
              disabled={state.kind !== "inspected" || state.view.blocked}
              disclosure={{ kind: "none" }}
              className={styles["action"]}
              onClick={model.onRemove}
            >
              {state.kind === "inspected" || state.kind === "removing" ? state.view.submit : "削除"}
            </Button>
          )}
        </div>
      </Surface>
    </Dialog>
  )
}

/** 断られた理由は、検査の赤い帯（消さない理由・捨てる知らせ）より先に出す。 */
function alertOf(state: WorktreeRemoval): string {
  switch (state.kind) {
    case "unreadable":
      return state.reason
    case "inspected":
      return state.reason ?? state.view.alert ?? ""
    case "inspecting":
    case "removing":
    case "removed":
      return ""
  }
}

function noticeOf(state: WorktreeRemoval): string {
  switch (state.kind) {
    case "removing":
      return "消している…"
    case "removed":
      return state.notice
    case "inspecting":
    case "inspected":
    case "unreadable":
      return ""
  }
}
