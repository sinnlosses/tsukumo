// 作業中か答え待ちのセッションを閉じる前の確認。初めのフォーカスは「キャンセル」。

import type { ReactElement } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { ConfirmDialog } from "../../../ui/confirm-dialog/confirm-dialog.tsx"
import { closeAlertOf } from "../domain/session-close.ts"
import { worktreeNameOf } from "../domain/session-row-view.ts"
import styles from "./session-close-dialog.module.css"

const RECORD_NOTE =
  "会話の記録は残る。同じ作業ツリーのセッションで、「セッション」の一覧から続きを開ける。"

export function SessionCloseDialog(props: {
  readonly overview: SessionOverview
  readonly onConfirm: () => void
  readonly onCancel: () => void
}): ReactElement {
  const { overview } = props
  const alert = closeAlertOf(overview.status)
  const heading = `セッション ${String(overview.slot)} を閉じる`
  return (
    <ConfirmDialog
      ariaLabel={heading}
      heading={heading}
      note={
        <span className={styles["close-note"]}>
          <span>{`${worktreeNameOf(overview.cwd)} で動いているセッション。`}</span>
          {alert !== "" && <span className={styles["close-alert"]}>{alert}</span>}
          <span>{RECORD_NOTE}</span>
        </span>
      }
      cancelLabel="キャンセル"
      confirm={{ label: "閉じる", tone: "danger", onPress: props.onConfirm }}
      onClose={props.onCancel}
    />
  )
}
