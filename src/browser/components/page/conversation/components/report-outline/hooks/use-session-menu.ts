// 左の列のカードの頭の題と、題を押した一覧の開閉。カードと同じ寿命を持つ。

import { useRef, type RefObject } from "react"

import type { SessionReportSummary } from "../../../../../../../shared/session/session-report-index.ts"
import { currentSessionTitle } from "../../../../../../features/session-switcher/session-switcher-row.ts"
import { useFirstTurnTitle } from "../../../../../../features/session-switcher/use-first-turn-title.ts"
import { useSessionReports } from "../../../../../../features/session-switcher/use-session-report-list.ts"
import { useCloseOnPhoneWidthChange } from "../../../../../../hooks/use-close-on-phone-width-change.ts"
import { useUnmountEffect } from "../../../../../../hooks/use-mount-effect.ts"
import { useSessionSwitcherRequest } from "../../../../../../stores/session-switcher-request.ts"
import { currentSessionIdOf, useSession } from "../../../../../../stores/session.ts"
import { nowEpochMilliseconds } from "../../../../../../utils/clock.ts"

export type SessionMenuModel = {
  /** いまのセッションの題。 */
  readonly title: string
  /** 題のボタン。 */
  readonly titleRef: RefObject<HTMLButtonElement | null>
  readonly open: boolean
  /** 開いた時刻（エポックミリ秒）。閉じているあいだは意味を持たない。 */
  readonly openedAt: number
  /** 保存したレポートの索引。最初に開くまでは空。 */
  readonly reports: readonly SessionReportSummary[]
  readonly onToggle: () => void
  readonly onClose: () => void
}

export function useSessionMenu(): SessionMenuModel {
  const titleRef = useRef<HTMLButtonElement>(null)
  const openedAt = useSessionSwitcherRequest(({ surface }) =>
    surface.kind === "menu" ? surface.openedAt : undefined,
  )
  const openMenu = useSessionSwitcherRequest((state) => state.openMenu)
  const close = useSessionSwitcherRequest((state) => state.close)
  const open = openedAt !== undefined
  const reports = useSessionReports(open)
  const currentSessionId = useSession(currentSessionIdOf)
  const named = useSession(
    (session) =>
      session.state.sessions.find((choice) => choice.sessionId === currentSessionIdOf(session))
        ?.heading,
  )
  const firstTurnTitle = useFirstTurnTitle()

  const onClose = (): void => {
    close("menu")
  }
  useCloseOnPhoneWidthChange(open, onClose)
  // 会話の画面は `<Activity>` で隠れるだけで外れない。隠れたときにも走るのは effect の後始末だけ。
  useUnmountEffect(onClose)

  return {
    title: currentSessionTitle({
      named,
      taskName: reports.find((report) => report.sessionId === currentSessionId)?.lastTaskName,
      firstTurnTitle,
    }),
    titleRef,
    open,
    openedAt: openedAt ?? 0,
    reports,
    onToggle: () => {
      if (open) {
        onClose()
      } else if (titleRef.current !== null) {
        openMenu(nowEpochMilliseconds(), titleRef.current)
      }
    },
    onClose,
  }
}
