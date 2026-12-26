// タブの題の書き手。画面には何も出さない。
// 描いているセッションが替わっても作り直されない場所に置く（作り直すと、印の付いた題を元の題として読んでしまう）。

import { type ReactElement, useState } from "react"

import { hasInquiry, newestTurnResultOf } from "../../../shared/session/conversation-moment.ts"
import type { LatestWorkPlan } from "../../../shared/session/work-plan.ts"
import { awaitingCountOf } from "../../domain/awaiting-session.ts"
import { useExternalSync } from "../../hooks/use-external-sync.ts"
import { useCurrentTurnSteps } from "../../stores/current-turn-step-list.ts"
import { useSessionOverview } from "../../stores/session-overview.ts"
import { useSession } from "../../stores/session.ts"
import { useShownLane } from "../page/conversation/hooks/use-shown-lane.ts"
import {
  awaitingTabTitleOf,
  endedWhileHiddenOf,
  tabTitleMarkOf,
  tabTitleOf,
  tabTitleProgressOf,
} from "./domain/tab-title-mark.ts"

const NO_PLAN = { kind: "none" } as const satisfies LatestWorkPlan

export function TabTitle(): ReactElement {
  const [originalTitle] = useState(() => document.title)
  const title = useTitle(originalTitle)
  useExternalSync(() => {
    document.title = title
  }, [title])
  return <></>
}

function useTitle(originalTitle: string): string {
  const pendingActive = useSession((session) => hasInquiry(session.state))
  const newestTurnResult = useSession((session) => newestTurnResultOf(session.state))
  const chatMode = useSession((session) => session.state.chatMode)
  const awaiting = useSessionOverview((state) => awaitingCountOf(state.overviews ?? []))
  const closed = useSessionOverview((state) => state.shown.kind === "gone")
  const switchCount = useSessionOverview((state) => state.switchCount)
  const turnStepList = useCurrentTurnSteps()
  const shownLane = useShownLane()
  // 雑談モードは答え待ちの数だけ。
  const newestResult = chatMode ? "no-report" : newestTurnResult

  // 隠れているあいだに終わったか。結果が変わった時点の `document.hidden` で決め、表に戻ったら外す（保存しない）。
  const [tracked, setTracked] = useState({
    result: newestResult,
    switchCount,
    endedWhileHidden: false,
  })
  if (tracked.result !== newestResult || tracked.switchCount !== switchCount) {
    setTracked({
      result: newestResult,
      switchCount,
      endedWhileHidden:
        tracked.switchCount === switchCount &&
        endedWhileHiddenOf(tracked.result, newestResult, document.hidden),
    })
  }
  useExternalSync(() => {
    const onVisibilityChange = (): void => {
      if (!document.hidden) {
        setTracked((current) => ({ ...current, endedWhileHidden: false }))
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [])

  // 概況はまとめて届くので、描いている件の答え待ちは会話の状態からも数える。
  const awaitingShown = pendingActive && !closed ? 1 : 0
  if (awaiting > 0 || awaitingShown > 0) {
    return awaitingTabTitleOf(originalTitle, Math.max(awaiting, awaitingShown))
  }
  if (closed) {
    return originalTitle
  }
  return tabTitleOf(
    originalTitle,
    tabTitleMarkOf({ newestResult, endedWhileHidden: tracked.endedWhileHidden }),
    tabTitleProgressOf({
      newestResult,
      plan: turnStepList.kind === "turn" ? turnStepList.plan : NO_PLAN,
      ...(shownLane.kind === "lane"
        ? {
            lane: {
              taskId: shownLane.view.lane.taskId,
              plan: shownLane.view.plan,
              status: shownLane.view.status,
            },
          }
        : {}),
    }),
  )
}
