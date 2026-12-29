// メインビューに描いている姿を読む口。
// 完了したレポートへ替わる前の消えているあいだは、閉じる直前の姿（`MainViewContent` の `before`）を返す。

import type { SessionState } from "../../../../../shared/session/session-state.ts"
import { useSession } from "../../../../stores/session.ts"
import { beforeOf, useMainViewContent } from "../stores/main-view-content.ts"

export function useShownSession<T>(selector: (state: SessionState) => T): T {
  const before = useMainViewContent((state) => beforeOf(state.content))
  return useSession((session) => selector(before ?? session.state))
}
