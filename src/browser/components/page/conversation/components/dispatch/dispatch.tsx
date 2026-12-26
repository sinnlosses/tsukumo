// 入力欄一式（<Composer>）。
// 状態の印（タブのタイトルの先頭の印・答え待ちの枠の色・ハブの格子へ渡す状態の語）とタブの知らせはここが出す。

import { useRef, useState, type ReactElement } from "react"

import { conversationMoment } from "../../../../../../shared/session/conversation-moment.ts"
import type { LatestWorkPlan } from "../../../../../../shared/session/work-plan.ts"
import { useExternalSync } from "../../../../../hooks/use-external-sync.ts"
import { GRID_ROOM_STATUS_MESSAGE_KIND, toGrid } from "../../../../../lib/grid-key.ts"
import { useCurrentTurnSteps } from "../../../../../stores/current-turn-step-list.ts"
import { useMainViewTurns } from "../../../../../stores/main-view-turn.ts"
import { useSession } from "../../../../../stores/session.ts"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import { hasInquiry } from "../../domain/inquiry-answer.ts"
import { roomStatusOf } from "../../domain/room-status.ts"
import {
  endedWhileHiddenOf,
  tabTitleMarkOf,
  tabTitleOf,
  tabTitleProgressOf,
} from "../../domain/tab-title-mark.ts"
import { turnResultsOf } from "../../domain/turn-result.ts"
import { viewNoticeOf } from "../../domain/view-notice.ts"
import { useShownLane } from "../../hooks/use-shown-lane.ts"
import { Composer } from "./composer.tsx"
import styles from "./dispatch.module.css"

const NO_PLAN = { kind: "none" } as const satisfies LatestWorkPlan

export function Dispatch(): ReactElement {
  const pendingActive = useSession((session) => hasInquiry(session.state))
  const turns = useMainViewTurns()
  const moment = useSession((session) => conversationMoment(session.state))
  const turnStepList = useCurrentTurnSteps()
  const shownLane = useShownLane()
  const chatMode = useSession((session) => session.state.chatMode)
  // 雑談モードは答え待ちの印だけ。
  const newestResult = chatMode ? "no-report" : (turnResultsOf(turns, moment).at(-1) ?? "no-report")
  // 最初に読んだ元のタイトルへ戻す（読むのは1回だけ）。
  const [originalTitle] = useState(() => document.title)
  // 隠れているあいだに終わったか。結果が変わった時点の `document.hidden` で決め、表に戻ったら外す（保存しない）。
  const [tracked, setTracked] = useState({ result: newestResult, endedWhileHidden: false })
  if (tracked.result !== newestResult) {
    setTracked({
      result: newestResult,
      endedWhileHidden: endedWhileHiddenOf(tracked.result, newestResult, document.hidden),
    })
  }
  const { endedWhileHidden } = tracked

  // タブの知らせの帳簿。描画に使わないので ref に持ち、触るのは下の effect と visibilitychange のハンドラだけ。
  const dispatch = useSession((session) => session.dispatch)
  const previousNoticeInput = useRef({ pendingActive, newestResult })
  const noticeRaised = useRef(false)

  useExternalSync(() => {
    const onVisibilityChange = (): void => {
      if (!document.hidden) {
        setTracked((current) => ({ ...current, endedWhileHidden: false }))
        if (noticeRaised.current) {
          noticeRaised.current = false
          void dispatch.host.noticeView({ notice: { kind: "clear" } })
        }
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [dispatch])

  useExternalSync(() => {
    const next = { pendingActive, newestResult }
    const event = viewNoticeOf(previousNoticeInput.current, next, document.hidden)
    previousNoticeInput.current = next
    if (event !== "none") {
      noticeRaised.current = true
      void dispatch.host.noticeView({ notice: { kind: "raise", event } })
    }
  }, [pendingActive, newestResult, dispatch])

  const progress = tabTitleProgressOf({
    pendingActive,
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
  })

  useExternalSync(() => {
    document.title = tabTitleOf(
      originalTitle,
      tabTitleMarkOf({ pendingActive, newestResult, endedWhileHidden }),
      progress,
    )
  }, [pendingActive, newestResult, endedWhileHidden, originalTitle, progress])

  const roomStatus = roomStatusOf({ pendingActive, newestResult })
  const awaitingHello = useSession((session) => session.generation === 0)
  useExternalSync(() => {
    if (!awaitingHello) {
      toGrid({ kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: roomStatus })
    }
  }, [roomStatus, awaitingHello])

  return (
    <VStack
      element="div"
      name={{ kind: "none" }}
      gap="sm"
      align="stretch"
      justify="start"
      wrap="nowrap"
      className={styles["dispatch"]}
    >
      {pendingActive && <div className={styles["dispatch-pending-glow"]} aria-hidden="true" />}
      <Composer />
    </VStack>
  )
}
