// サーバを終える前の確認。初めのフォーカスは「キャンセル」。

import type { ReactElement } from "react"

import { ConfirmDialog } from "../../../ui/confirm-dialog/confirm-dialog.tsx"
import { useInterruptionAlert } from "../hooks/use-interruption-alert.ts"
import { EndingNote } from "./ending-note.tsx"

const HEADING = "tsukumo を止めて終わる"

export function ServerStopDialog(props: {
  readonly onConfirm: () => void
  readonly onCancel: () => void
}): ReactElement {
  const alert = useInterruptionAlert("止める")
  return (
    <ConfirmDialog
      ariaLabel={HEADING}
      heading={HEADING}
      note={
        <EndingNote
          target="全部のセッションを閉じて、サーバを終える。"
          alert={alert}
          kept="会話の記録は残り、次に起動したとき同じ番号で並ぶ。"
        />
      }
      cancelLabel="キャンセル"
      confirm={{ label: "止めて終わる", tone: "danger", onPress: props.onConfirm }}
      onClose={props.onCancel}
    />
  )
}
