// ハブのページで開いているダイアログ1つを描く。部屋の確認と「全部止めて終わる」は確認の部品、追加と削除は欄と段を持つダイアログ。

import type { ReactElement } from "react"

import { ConfirmDialog } from "../../../../ui/confirm-dialog/confirm-dialog.tsx"
import { ROOM_CONFIRM_VERBS, ROOM_RECORD_NOTE } from "../../domain/hub-dialog.ts"
import { stopAllMessage } from "../../domain/hub-page.ts"
import type { HubSnapshot } from "../../domain/hub-snapshot.ts"
import type { HubOperationModel } from "../../hooks/use-hub-operation.ts"
import type { HubPageModel } from "../../hooks/use-hub-page.ts"
import { AddRoomDialog } from "./add-room-dialog.tsx"
import styles from "./hub-dialog.module.css"
import { WorktreeRemoveDialog } from "./worktree-remove-dialog.tsx"

export function HubDialogHost(props: {
  readonly snapshot: HubSnapshot
  readonly page: HubPageModel
  readonly operations: HubOperationModel
}): ReactElement {
  const { page, operations } = props
  const { dialog } = page
  const onClose = (): void => {
    page.onInput({ kind: "dialog", dialog: { kind: "none" } })
  }
  switch (dialog.kind) {
    case "none":
      return <></>
    case "add-room":
      return (
        <AddRoomDialog
          choices={props.snapshot.addRoom}
          start={dialog.start}
          onClose={onClose}
          onAccepted={operations.onAccepted}
        />
      )
    case "room-confirm": {
      const verb = ROOM_CONFIRM_VERBS[dialog.operation]
      const heading = `${dialog.room}を${verb}`
      return (
        <ConfirmDialog
          ariaLabel={heading}
          heading={heading}
          note={
            <span className={styles["confirm-note"]}>
              <span>{`${dialog.worktree} で動いている部屋。`}</span>
              <span className={styles["confirm-alert"]}>{dialog.alert}</span>
              <span>{ROOM_RECORD_NOTE}</span>
            </span>
          }
          cancelLabel="キャンセル"
          confirm={{
            label: verb,
            tone: "danger",
            onPress: () => {
              operations.onConfirmRoom(dialog)
            },
          }}
          onClose={onClose}
        />
      )
    }
    case "worktree-remove":
      return (
        <WorktreeRemoveDialog
          worktree={dialog.worktree}
          statuses={page.statuses}
          onClose={onClose}
          onAccepted={operations.onAccepted}
        />
      )
    case "stop-all":
      return (
        <ConfirmDialog
          ariaLabel="全部止めて終わる"
          heading="全部止めて終わる"
          note={stopAllMessage(props.snapshot.stopAllRoomPorts, page.statuses)}
          cancelLabel="キャンセル"
          confirm={{ label: "全部止めて終わる", tone: "danger", onPress: operations.onStopAll }}
          onClose={onClose}
        />
      )
  }
}
