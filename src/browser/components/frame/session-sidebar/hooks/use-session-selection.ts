// サイドバーから会話の画面のセッションを替える口と、替わったあとのフォーカスの置き場所。
// 会話の画面は替わるときに作り直すので、フォーカスの合図は、選んだ件を描いたあとに出す。

import { useRef } from "react"

import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import { isPhoneWidth } from "../../../../hooks/use-phone-width.ts"
import { useComposerFocus } from "../../../../stores/composer-focus.ts"
import { useInquiryJump } from "../../../../stores/inquiry-jump.ts"
import { enterScreen } from "../../../../stores/screen.tsx"
import { useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { useSession } from "../../../../stores/session.ts"
import type { SessionArrival, SessionKeyTarget } from "../domain/session-key.ts"

/** 件を選んで会話の画面を出す。引き出しは閉じる。 */
export type SessionSelection = (target: SessionKeyTarget) => void

export function useSessionSelection(): SessionSelection {
  const shown = useSessionOverview((state) => state.shown)
  const awaitedRef = useRef<SessionKeyTarget>(undefined)

  useExternalSync(() => {
    const awaited = awaitedRef.current
    if (awaited !== undefined && shown.kind === "drawn" && shown.slot === awaited.slot) {
      awaitedRef.current = undefined
      focusOn(awaited.arrival)
    }
  }, [shown])

  return (target) => {
    useSessionSidebar.getState().closeDrawer()
    if (shown.kind === "drawn" && shown.slot === target.slot) {
      enterScreen("conversation")
      focusOn(target.arrival)
      return
    }
    awaitedRef.current = target
    useSession.getState().selectSlot(target.slot)
  }
}

function focusOn(arrival: SessionArrival): void {
  if (arrival === "inquiry") {
    useInquiryJump.getState().requestJump({ focus: true })
    return
  }
  // 狭い画面では、選んだだけでキーボードを出さない。
  if (!isPhoneWidth()) {
    useComposerFocus.getState().requestFocus()
  }
}
