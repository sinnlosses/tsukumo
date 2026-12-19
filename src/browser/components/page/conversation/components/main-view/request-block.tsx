// 依頼を出す部品。見ているやり取りの依頼を、本文の頭に札の列・添えた画像のコピー・地の文（広い画面は10行・狭い画面は2行まで）の順で出す。
// 札の列は slash コマンドと箱、地の文が ID だけの依頼ではタスク（ID と題）。
// 文の途中にある ID は地の文の中の押せる札で、字を抜かない。
// 地の文がその行数で切れたときだけ「全文」が出て、開くと元の文面の全文が出て「畳む」で畳み直す。
// この塊の見出しは `h2` で、レポートの見出しはその下の段に置く（`REPORT_HEADING_TAG`）。

import clsx from "clsx"
import { Fragment, useState, type ReactElement } from "react"

import type { TaskSummaryResult } from "../../../../../../shared/repository/task-summary.ts"
import type { MainViewRequest } from "../../../../../../shared/session/main-view-shape.ts"
import { withOccurrenceKeys } from "../../../../../domain/occurrence-key.ts"
import { MapBoxBadge } from "../../../../../features/architecture-map/map-box-badge.tsx"
import { useTaskBoardRequest } from "../../../../../stores/task-board-request.ts"
import { isActivationKey } from "../../../../../utils/activation-key.ts"
import { localTimeZoneId } from "../../../../../utils/clock.ts"
import { focusPressedOpener } from "../../../../../utils/focus-return.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { Heading } from "../../../../ui/heading/heading.tsx"
import { HoverCard } from "../../../../ui/hover-card/hover-card.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { recordClockStamp, type ClockStamp } from "../../domain/clock-stamp.ts"
import { turnRequestLines } from "../../domain/turn-title.ts"
import { PromptDocumentCards, PromptImageThumbnails } from "../prompt-image/prompt-image.tsx"
import { requestChips, type RequestChipTask } from "./domain/request-chip-split.ts"
import { useClamped } from "./hooks/use-clamped.ts"
import styles from "./main-view.module.css"

const REQUEST_LABEL = "依頼"
const OPEN_LABEL = "全文"
const COLLAPSE_LABEL = "畳む"
/** タスクの札に重ねたときの札の頭の行。本文はタスクの題。 */
const TASK_CARD_KIND = "タスク · 押すと開く"

type RequestBlockProps = {
  readonly request: MainViewRequest
  readonly tasks: TaskSummaryResult
  /** 吹き出しの下に時刻を出すか。広い画面は流れの投稿の行が時刻を持つので出さない。 */
  readonly withTime: boolean
}

export function RequestBlock(props: RequestBlockProps): ReactElement {
  const [expanded, setExpanded] = useState(false)
  const chips = requestChips(props.request.text, props.tasks)
  const images = props.request.images
  const tasks = chips.kind === "task-chips" ? chips.tasks : []
  const segments = chips.kind === "prose" ? chips.segments : []
  const inlineChipCount = segments.filter((segment) => segment.kind === "task").length
  const { ref, clamped, visibleChips } = useClamped<HTMLDivElement>(inlineChipCount)
  const hasChips = chips.command !== undefined || chips.mapBox !== undefined || tasks.length > 0
  const full = turnRequestLines(props.request).join("\n")
  const hasProse = segments.length > 0
  const { at } = props.request
  const clock: ClockStamp =
    at === undefined || !props.withTime
      ? { kind: "unknown" }
      : recordClockStamp({ kind: "stamped", at }, localTimeZoneId())

  return (
    <section className={styles["request-block"]}>
      <Heading level={2} tone="ink-quiet" weight="normal" className={styles["request-label"]}>
        {REQUEST_LABEL}
      </Heading>
      {hasChips && (
        <div className={styles["request-chips"]}>
          {chips.mapBox !== undefined && <MapBoxBadge badge={chips.mapBox} />}
          {chips.command !== undefined && (
            <Chip className={styles["is-command"] ?? ""}>{chips.command}</Chip>
          )}
          {tasks.map((task) => (
            <span key={task.id} className={styles["request-chip-group"]}>
              <TaskChip task={task} text={task.id} inline={false} />
              <Chip className={styles["is-summary"]}>{task.summary}</Chip>
            </span>
          ))}
        </div>
      )}
      <PromptImageThumbnails images={images} />
      <PromptDocumentCards documents={props.request.documents} />
      {(hasProse || expanded) && (
        <div className={styles["request-row"]}>
          <div
            className={clsx(styles["request-lines"], expanded && styles["is-expanded"])}
            ref={ref}
          >
            <Text element="span" size="inherit" tone="inherit" weight="inherit" className="">
              {expanded
                ? full
                : withOccurrenceKeys(segments, (segment) => segment.text).map(
                    ({ key, item: segment }, index) =>
                      segment.kind === "task" ? (
                        <TaskChip
                          key={key}
                          task={segment.task}
                          text={segment.text}
                          inline
                          focusable={
                            segments.slice(0, index).filter((s) => s.kind === "task").length <
                            visibleChips
                          }
                        />
                      ) : (
                        <Fragment key={key}>{segment.text}</Fragment>
                      ),
                  )}
            </Text>
          </div>
          {(expanded || clamped) && (
            <Button
              variant="ghost"
              size="action"
              pressed="none"
              disabled={false}
              disclosure={{ kind: "expander", expanded }}
              className={styles["request-more"]}
              onClick={() => {
                setExpanded(!expanded)
              }}
            >
              <span
                className={clsx(styles["request-chevron"], expanded && styles["is-expanded"])}
                aria-hidden="true"
              />
              {expanded ? COLLAPSE_LABEL : OPEN_LABEL}
            </Button>
          )}
        </div>
      )}
      {clock.kind === "known" && (
        <time className={styles["request-time"]} dateTime={clock.dateTime}>
          {clock.text}
        </time>
      )}
    </section>
  )
}

type TaskChipProps = {
  readonly task: RequestChipTask
  /** 札に書く字。地の文の中では書かれたままの字（小文字もそのまま）。 */
  readonly text: string
  /** 地の文の中の札か（false は札の列の ID の札）。 */
  readonly inline: boolean
  /** Tab の止まり場所にするか。切り詰めの外に隠れた札は false。 */
  readonly focusable?: boolean
}

/** 押すとそのタスクをモーダルで開く札。`<button>` にせず `role="button"` の `span` にして、地の文の中でも行を崩さない。 */
function TaskChip(props: TaskChipProps): ReactElement {
  const openTask = useTaskBoardRequest((state) => state.openTask)
  const open = (element: HTMLElement): void => {
    focusPressedOpener(element)
    openTask(props.task.id, "")
  }
  return (
    <HoverCard kind={TASK_CARD_KIND} text={props.task.summary} placement="below">
      <span
        role="button"
        tabIndex={props.focusable === false ? -1 : 0}
        aria-haspopup="dialog"
        className={
          props.inline
            ? styles["request-task-inline"]
            : clsx(styles["request-chip"], styles["is-task"], styles["is-pressable"])
        }
        onClick={(event) => {
          open(event.currentTarget)
        }}
        onKeyDown={(event) => {
          if (!isActivationKey(event.key)) {
            return
          }
          event.preventDefault()
          open(event.currentTarget)
        }}
      >
        {props.inline ? (
          props.text
        ) : (
          <Text element="span" size="label" tone="inherit" weight="inherit" className="">
            {props.text}
          </Text>
        )}
      </span>
    </HoverCard>
  )
}

type ChipProps = {
  readonly className: string
  readonly children: string
}

function Chip(props: ChipProps): ReactElement {
  return (
    <span className={clsx(styles["request-chip"], props.className)}>
      <Text element="span" size="label" tone="inherit" weight="inherit" className="">
        {props.children}
      </Text>
    </span>
  )
}
