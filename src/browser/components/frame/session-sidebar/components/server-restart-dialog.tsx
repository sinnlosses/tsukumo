// 途切れるセッションがあるときの、サーバを起こし直す前の確認。初めのフォーカスは「キャンセル」。

import type { ReactElement } from "react"

import { ConfirmDialog } from "../../../ui/confirm-dialog/confirm-dialog.tsx"
import { useInterruptionAlert } from "../hooks/use-interruption-alert.ts"
import { EndingNote } from "./ending-note.tsx"

const HEADING = "tsukumo を起こし直す"

export function ServerRestartDialog(props: {
  readonly onConfirm: () => void
  readonly onCancel: () => void
}): ReactElement {
  const alert = useInterruptionAlert("起こし直す")
  return (
    <ConfirmDialog
      ariaLabel={HEADING}
      heading={HEADING}
      note={
        <EndingNote
          target="新しい版のサーバに入れ替える。"
          alert={alert}
          kept="全部のセッションが同じ番号で並び直し、次の依頼は会話の続きから始まる。"
        />
      }
      cancelLabel="キャンセル"
      confirm={{ label: "起こし直す", tone: "danger", onPress: props.onConfirm }}
      onClose={props.onCancel}
    />
  )
}
