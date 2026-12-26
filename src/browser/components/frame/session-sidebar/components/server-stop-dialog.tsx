// サーバを終える前の確認。初めのフォーカスは「キャンセル」。

import type { ReactElement } from "react"

import {
  interruptionAlertOf,
  sessionCensusOf,
} from "../../../../../shared/session/session-census.ts"
import { useSessionOverview } from "../../../../stores/session-overview.ts"
import { ConfirmDialog } from "../../../ui/confirm-dialog/confirm-dialog.tsx"
import { EndingNote } from "./ending-note.tsx"

const HEADING = "tsukumo を止めて終わる"

export function ServerStopDialog(props: {
  readonly onConfirm: () => void
  readonly onCancel: () => void
}): ReactElement {
  const overviews = useSessionOverview((state) => state.overviews) ?? []
  const census = sessionCensusOf(overviews.map(({ status }) => status))
  return (
    <ConfirmDialog
      ariaLabel={HEADING}
      heading={HEADING}
      note={
        <EndingNote
          target="全部のセッションを閉じて、サーバを終える。"
          alert={interruptionAlertOf(census)}
          kept="会話の記録は残り、次に起動したとき「セッション」の一覧から開ける。"
        />
      }
      cancelLabel="キャンセル"
      confirm={{ label: "止めて終わる", tone: "danger", onPress: props.onConfirm }}
      onClose={props.onCancel}
    />
  )
}
