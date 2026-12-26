// 狭い画面の引き出しの「やり取り」のタブ。このセッションのやり取りを古い順（新しいものが下）に1行ずつ並べる。
// 材料はやり取りの列と同じ（`useReportOutlineTurns`）で、2行目の時刻（`turnSpans`）はここでだけ引く。
//
// いまの回（最新のやり取りで、経過を数えているあいだ）は回る輪と淡い差し色の地で、2行目は「作業中 <経過>」。経過は頭と同じ数え方。
// 行を押すと引き出しを閉じ、会話の画面のそのやり取りへ移る。

import type { ReactElement } from "react"

import { isTurnCounting, turnElapsedClock } from "../../../../../../shared/session/turn-elapsed.ts"
import { usePhoneWidth } from "../../../../../hooks/use-phone-width.ts"
import { useNowWhile } from "../../../../../stores/clock.ts"
import { useNavDrawer } from "../../../../../stores/nav-drawer.ts"
import { useSession } from "../../../../../stores/session.ts"
import { showTurn, useTurnSelection } from "../../../../../stores/turn-selection.ts"
import { localTimeZoneId } from "../../../../../utils/clock.ts"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Spinner } from "../../../../ui/spinner/spinner.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { TURN_RESULT_MARKS } from "../../domain/turn-result-mark.ts"
import { useHiddenTurnCount, useReportOutlineTurns } from "../hooks/use-report-outline-turn-list.ts"
import { turnSpanLabel, turnSpans, type TurnSpan } from "./domain/turn-span.ts"
import styles from "./main-view.module.css"

const UNKNOWN_SPAN: TurnSpan = { kind: "unknown" }

const EMPTY_TEXT = "まだやり取りは無い"
const WORKING_LABEL = "作業中"

export function TurnList(): ReactElement {
  const turns = useReportOutlineTurns()
  const hiddenTurnCount = useHiddenTurnCount()
  const records = useSession((session) => session.state.records)
  const spans = turnSpans(records)
  const { activeTurnId } = useTurnSelection()
  const turn = useSession((session) => session.state.turn)
  const backgroundTaskCount = useSession((session) => session.state.backgroundTasks.length)
  const closeDrawer = useNavDrawer((state) => state.close)
  // 広い画面では回る印を流れの末尾の行に1個だけ残すので、ここは止めた印にする。
  const phoneWidth = usePhoneWidth()
  const counting = isTurnCounting(turn, backgroundTaskCount)
  const now = useNowWhile(counting)
  const timeZone = localTimeZoneId()
  const newestTurnId = turns.at(-1)?.id

  if (turns.length === 0) {
    return <p className={styles["turn-list-empty"]}>{EMPTY_TEXT}</p>
  }

  return (
    <>
      {hiddenTurnCount > 0 && (
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["turn-list-hidden"]}
        >
          これより前の {hiddenTurnCount}&nbsp;件は表示していない
        </Text>
      )}
      <ol className={styles["turn-list"]}>
        {turns.map((entry) => {
          const working = counting && entry.id === newestTurnId
          const result = TURN_RESULT_MARKS[entry.result]
          const spanLabel = working
            ? `${WORKING_LABEL} ${turnElapsedClock(turn, backgroundTaskCount, now)}`
            : turnSpanLabel(spans.get(entry.id) ?? UNKNOWN_SPAN, timeZone)
          return (
            <li key={entry.id}>
              <RowButton
                hover="self"
                className={styles["turn-list-row"]}
                attributes={{
                  "data-result": entry.result,
                  ...(working && { "data-state": "working" }),
                }}
                current={entry.id === activeTurnId ? true : undefined}
                ariaLabel={`${working ? WORKING_LABEL : result.label}: ${entry.title}`}
                onClick={() => {
                  closeDrawer()
                  showTurn(entry.id)
                }}
              >
                <span className={styles["turn-list-mark"]} aria-hidden="true">
                  {working && phoneWidth ? (
                    <Spinner className="" />
                  ) : working ? (
                    TURN_RESULT_MARKS.working.mark
                  ) : (
                    result.mark
                  )}
                </span>
                <span className={styles["turn-list-body"]}>
                  <span className={styles["turn-list-title"]}>{entry.title}</span>
                  {spanLabel !== "" && (
                    <span className={styles["turn-list-span"]}>{spanLabel}</span>
                  )}
                </span>
              </RowButton>
            </li>
          )
        })}
      </ol>
    </>
  )
}
