// 入力欄一式（<Composer>）。
// 答え待ちの枠の色・ハブの格子へ渡す状態の語・タブの知らせはここが出す。

import { useRef, type ReactElement } from "react"

import {
  hasInquiry,
  newestTurnResultOf,
  roomStatusOf,
} from "../../../../../../shared/session/conversation-moment.ts"
import { useExternalSync } from "../../../../../hooks/use-external-sync.ts"
import { GRID_ROOM_STATUS_MESSAGE_KIND, toGrid } from "../../../../../lib/grid-key.ts"
import { useSession } from "../../../../../stores/session.ts"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import { viewNoticeOf } from "../../domain/view-notice.ts"
import { Composer } from "./composer.tsx"
import styles from "./dispatch.module.css"

export function Dispatch(): ReactElement {
  const pendingActive = useSession((session) => hasInquiry(session.state))
  const newestTurnResult = useSession((session) => newestTurnResultOf(session.state))
  const chatMode = useSession((session) => session.state.chatMode)
  // 雑談モードは答え待ちだけを知らせる。
  const newestResult = chatMode ? "no-report" : newestTurnResult

  // タブの知らせの帳簿。描画に使わないので ref に持ち、触るのは下の effect と visibilitychange のハンドラだけ。
  const dispatch = useSession((session) => session.dispatch)
  const previousNoticeInput = useRef({ pendingActive, newestResult })
  const noticeRaised = useRef(false)

  useExternalSync(() => {
    const onVisibilityChange = (): void => {
      if (!document.hidden && noticeRaised.current) {
        noticeRaised.current = false
        void dispatch.host.noticeView({ notice: { kind: "clear" } })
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
