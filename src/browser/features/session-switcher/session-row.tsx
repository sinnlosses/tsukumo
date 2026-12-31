// セッションの一覧の行の中身（1段目の題・2段目の手がかり・右端のピン）。行の入れ物と押したときの振る舞いは一覧の側が持つ。

import type { ReactElement } from "react"

import { Button } from "../../components/ui/button/button.tsx"
import { PinIcon } from "../../components/ui/icon/icon.tsx"
import { Text } from "../../components/ui/text/text.tsx"
import type { SessionBrowserRow } from "./session-browser-group.ts"
import { sessionPinExpiry } from "./session-pin-expiry.ts"
import styles from "./session-row.module.css"
import type { SessionSwitcherRow } from "./session-switcher-row.ts"
import type { SessionRowActions } from "./use-session-row-action.ts"

const CURRENT_MARK = "いま"
const OCCUPIED_MARK = "別のウィンドウで使用中"
const PIN_LABEL = "ピン留めする"
const UNPIN_LABEL = "ピンを外す"

export function SessionRowHeading(props: {
  readonly heading: string
  readonly weight: "inherit" | "normal" | "semibold"
}): ReactElement {
  return (
    <Text
      element="span"
      size="secondary"
      tone="inherit"
      weight={props.weight}
      className={styles["session-row-heading"]}
    >
      {props.heading}
    </Text>
  )
}

type SessionRowFactsProps = {
  readonly row: SessionBrowserRow
  readonly openedAt: number
  /** `clock` は時刻だけ、`dated` は昨日より前の行に日付も付ける。 */
  readonly time: "clock" | "dated"
  /** 作業ツリー名を出す行。`elsewhere` はほかの作業ツリーの行だけ。 */
  readonly worktree: "always" | "never" | "elsewhere"
}

export function SessionRowFacts(props: SessionRowFactsProps): ReactElement {
  const { row, openedAt, time, worktree } = props
  const session = row.kind === "session" ? row : undefined
  const expiry = session?.pin === undefined ? undefined : sessionPinExpiry(session.pin, openedAt)
  const timeLabel = time === "clock" ? row.clockLabel : row.timeLabel
  const worktreeShown =
    worktree === "always" || (worktree === "elsewhere" && session?.inCurrentWorktree === false)
  return (
    <span className={styles["session-row-facts"]}>
      {session?.current === true && (
        <span className={styles["session-row-current"]}>{CURRENT_MARK}</span>
      )}
      {timeLabel !== "" && <span className={styles["session-row-code"]}>{timeLabel}</span>}
      {row.taskIds.map((taskId) => (
        <span key={taskId} className={styles["session-row-code"]}>
          {taskId}
        </span>
      ))}
      {row.headingShared && <span className={styles["session-row-code"]}>{row.shortId}</span>}
      {worktreeShown && session !== undefined && <span>{session.worktree}</span>}
      {session?.occupiedElsewhere === true && <span>{OCCUPIED_MARK}</span>}
      {expiry?.near === true && (
        <span className={styles["session-row-expiry"]} title={expiry.title}>
          {expiry.label}
        </span>
      )}
    </span>
  )
}

export function SessionPinCell({
  row,
  actions,
  picked,
}: {
  readonly row: SessionSwitcherRow
  readonly actions: SessionRowActions
  readonly picked: boolean
}): ReactElement {
  const pinned = row.pin !== undefined
  const label = pinned ? UNPIN_LABEL : PIN_LABEL
  const refusal = actions.pinRefusalTitle(row.sessionId)
  return (
    <div role="gridcell" className={styles["session-row-pin"]}>
      <Button
        tabIndex={picked ? 0 : -1}
        variant="ghost"
        size="label"
        pressed="none"
        disabled={refusal !== undefined}
        ariaLabel={label}
        disclosure={{ kind: "none" }}
        title={refusal ?? label}
        className={styles["session-row-pin-button"]}
        onClick={() => {
          actions.setPinned(row.sessionId, !pinned)
        }}
      >
        <PinIcon />
      </Button>
    </div>
  )
}
