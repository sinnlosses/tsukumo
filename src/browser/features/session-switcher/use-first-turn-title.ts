// いまのセッションの最初のやり取りの題。
// 画面が持つやり取りは集計期間で古い方から落ちるので、状態が別に持つ最初の依頼の文から作る。

import { requestTitle } from "../../domain/main-view/turn-title.ts"
import { useSession } from "../../stores/session.ts"

export function useFirstTurnTitle(): string | undefined {
  return useSession((session) => {
    const text = session.state.firstRequestText
    return text === undefined ? undefined : requestTitle(text)
  })
}
