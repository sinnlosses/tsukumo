// 中断・送信・「新規」のボタンと経過/所要の表示の入口。

import type { ReactElement } from "react"

import { usePhoneTurnAction } from "./hooks/use-phone-turn-action.ts"
import { useTurnStatus } from "./hooks/use-turn-status.ts"
import {
  PresentationalPhoneTurnAction,
  PresentationalTurnStatus,
  type NewSessionButton,
} from "./presentational-turn-status.tsx"

export function TurnStatus({
  newSession,
}: {
  readonly newSession: NewSessionButton
}): ReactElement {
  return <PresentationalTurnStatus {...useTurnStatus()} newSession={newSession} />
}

/** 狭い画面（760px 以下）の入力欄の右の丸ボタン（■ か ↑）。 */
export function PhoneTurnAction(): ReactElement {
  return <PresentationalPhoneTurnAction {...usePhoneTurnAction()} />
}
