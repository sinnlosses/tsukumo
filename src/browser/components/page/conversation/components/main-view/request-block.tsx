// 依頼を出す部品。見ているやり取りの依頼を、本文の頭に札の列・添えた画像のコピー・地の文（広い画面は10行・狭い画面は2行まで）の順で出す。
// 札は slash コマンドとタスク（ID と題）。地の文がその行数で切れたときだけ「全文」が出て、
// 開くと元の文面の全文が出て「畳む」で畳み直す。
// この塊の見出しは `h2` で、レポートの見出しはその下の段に置く（`REPORT_HEADING_TAG`）。

import clsx from "clsx"
import { useState, type ReactElement } from "react"

import type { TaskSummaryResult } from "../../../../../../shared/repository/task-summary.ts"
import type { MainViewRequest } from "../../../../../../shared/session/main-view-shape.ts"
import { MapBoxBadge } from "../../../../../features/architecture-map/map-box-badge.tsx"
import { localTimeZoneId } from "../../../../../utils/clock.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { Heading } from "../../../../ui/heading/heading.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { recordClockStamp, type ClockStamp } from "../../domain/clock-stamp.ts"
import { turnRequestLines } from "../../domain/turn-title.ts"
import { PromptDocumentCards, PromptImageThumbnails } from "../prompt-image/prompt-image.tsx"
import { requestChips } from "./domain/request-chip-split.ts"
import { useClamped } from "./hooks/use-clamped.ts"
import styles from "./main-view.module.css"

const REQUEST_LABEL = "依頼"
const OPEN_LABEL = "全文"
const COLLAPSE_LABEL = "畳む"

type RequestBlockProps = {
  readonly request: MainViewRequest
  readonly tasks: TaskSummaryResult
  /** 吹き出しの下に時刻を出すか。広い画面は流れの投稿の行が時刻を持つので出さない。 */
  readonly withTime: boolean
}

export function RequestBlock(props: RequestBlockProps): ReactElement {
  const [expanded, setExpanded] = useState(false)
  const { ref, clamped } = useClamped<HTMLParagraphElement>()
  const chips = requestChips(props.request.text, props.tasks)
  const images = props.request.images
  const hasChips =
    chips.command !== undefined || chips.mapBox !== undefined || chips.tasks.length > 0
  const full = turnRequestLines(props.request).join("\n")
  const hasProse = chips.prose !== ""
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
          {chips.tasks.map((task) => (
            <span key={task.id} className={styles["request-chip-group"]}>
              <Chip className={styles["is-task"]}>{task.id}</Chip>
              <Chip className={styles["is-summary"]}>{task.summary}</Chip>
            </span>
          ))}
        </div>
      )}
      <PromptImageThumbnails images={images} />
      <PromptDocumentCards documents={props.request.documents} />
      {(hasProse || expanded) && (
        <div className={styles["request-row"]}>
          <p className={clsx(styles["request-lines"], expanded && styles["is-expanded"])} ref={ref}>
            <Text element="span" size="inherit" tone="inherit" weight="inherit" className="">
              {expanded ? full : chips.prose}
            </Text>
          </p>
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
