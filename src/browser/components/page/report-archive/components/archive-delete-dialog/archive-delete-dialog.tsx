// 1件を消す前の確かめ。

import type { ReactElement } from "react"

import { ConfirmDialog } from "../../../../ui/confirm-dialog/confirm-dialog.tsx"
import { TrashIcon } from "../../../../ui/icon/icon.tsx"

export function ArchiveDeleteDialog(props: {
  /** 消すものの呼び名（日付・時刻・タスクの ID）。 */
  readonly target: string
  readonly onConfirm: () => void
  readonly onClose: () => void
}): ReactElement {
  return (
    <ConfirmDialog
      ariaLabel="このレポートを消しますか"
      heading="このレポートを消しますか"
      note={`${props.target}を消します。元に戻せません`}
      cancelLabel="キャンセル"
      confirm={{ label: "消す", icon: <TrashIcon />, tone: "danger", onPress: props.onConfirm }}
      onClose={props.onClose}
    />
  )
}
