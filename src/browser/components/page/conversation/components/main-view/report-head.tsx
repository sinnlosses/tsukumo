// レポートの結論部の頭（タスクの見出しの行とメタの行）。結論の一文はこの下のレポート本文の先頭にある。
// 見出しの行はタスクID・作業の名前・終わり方の札、メタの行はラベル・終えたフェーズのうちあるものだけを描き、1つも無ければ何も描かない。
// 終わり方の `stopped` は描かない。書いている途中のレポートは、まだ終わっていないので終わり方の札を出さない。

import { Fragment, type ReactElement } from "react"

import type { ReportTask, ReportTaskOutcome } from "../../../../../../shared/report/report-task.ts"
import { formatMeasured } from "../../../../../../shared/utils/elapsed-time.ts"
import { codeSpanParts } from "../../../../../domain/code-span.ts"
import type { MainViewPhaseLabel } from "../../../../../domain/main-view/main-view-shape.ts"
import { withOccurrenceKeys } from "../../../../../domain/occurrence-key.ts"
import { useSession } from "../../../../../stores/session.ts"
import { useTaskBoardRequest } from "../../../../../stores/task-board-request.ts"
import { Badge } from "../../../../ui/badge/badge.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "./main-view.module.css"

/** タスク見出し行の頭に置く、何のレポートかの語。`draft` は書いている途中のレポート。 */
export type ReportLabel = "none" | "interim" | "draft"

type ReportHeadProps = {
  readonly label: ReportLabel
  readonly task: ReportTask
  /** フェーズのまとめなら、終えたフェーズの見出し。 */
  readonly phase: MainViewPhaseLabel
  /** いちばん新しいやり取りのレポートか。終わり方を狭い画面の帯が言うかどうかを分ける。 */
  readonly latest: boolean
  /** タスクIDを字だけで出す（タスクのモーダルを持たない画面）。無指定は、一覧にあるタスクの ID を押せる。 */
  readonly plainTaskId?: boolean
}

export function ReportHead(props: ReportHeadProps): ReactElement | undefined {
  const { label, task, phase, latest } = props
  // 作業の名前がある書きかけの語は、頭の右（`DraftHead`）が持つ。
  const labelElsewhere = label === "draft" && task.kind !== "none"
  const meta = [
    ...(label === "none" || labelElsewhere || (label === "interim" && phase.kind === "phase")
      ? []
      : [<span key="label">{LABEL_TEXT[label]}</span>]),
    ...(phase.kind === "none"
      ? []
      : [
          <span key="phase">
            <span aria-hidden="true">{phase.skipped ? "－" : "✓"}</span> {phase.label}
          </span>,
          ...(phase.skipped ? [<span key="phase-skipped">飛ばした</span>] : []),
          <span key="phase-time">所要 {formatMeasured(phase.duration)}</span>,
        ]),
  ]
  if (task.kind === "none" && meta.length === 0) {
    return undefined
  }

  return (
    <header className={styles["report-head"]} data-latest={latest ? "true" : undefined}>
      {task.kind !== "none" && (
        <div className={styles["report-title-row"]}>
          {props.plainTaskId === true ? (
            <span className={styles["report-task-id"]}>{task.id}</span>
          ) : (
            <TaskId id={task.id} />
          )}
          {task.kind === "task" && (
            <h3 className={styles["report-headline"]}>
              {withOccurrenceKeys(codeSpanParts(task.name), (part) => part.text).map(
                ({ key, item: part }) =>
                  part.kind === "code" ? (
                    <code key={key} className={styles["report-headline-code"]}>
                      {part.text}
                    </code>
                  ) : (
                    <Fragment key={key}>{part.text}</Fragment>
                  ),
              )}
            </h3>
          )}
          {label !== "draft" && task.outcome !== "stopped" && <Outcome outcome={task.outcome} />}
        </div>
      )}
      {meta.length > 0 && <p className={styles["report-meta"]}>{meta}</p>}
    </header>
  )
}

const LABEL_TEXT = {
  interim: "中間レポート",
  draft: "書きかけのレポート",
} as const satisfies Record<Exclude<ReportLabel, "none">, string>

const OUTCOME_VIEW = {
  finished: { mark: "✓", text: "完了", tone: "ok" },
  "awaiting-answer": { mark: "？", text: "答え待ち", tone: "warn" },
} as const satisfies Record<
  DrawnOutcome,
  { readonly mark: string; readonly text: string; readonly tone: "ok" | "warn" }
>

type DrawnOutcome = Exclude<ReportTaskOutcome, "stopped">

function Outcome(props: { readonly outcome: DrawnOutcome }): ReactElement {
  const view = OUTCOME_VIEW[props.outcome]
  return (
    <Badge tone={view.tone} className={styles["report-outcome"]}>
      {view.mark} {view.text}
    </Badge>
  )
}

/** タスクID。一覧にあるタスクなら押すとタスクのモーダルをそのタスクを選んで開き、無ければ字だけ。 */
function TaskId(props: { readonly id: string }): ReactElement {
  const listedId = useSession((session) =>
    session.state.tasks.kind === "known"
      ? session.state.tasks.items.find((item) => item.id.toLowerCase() === props.id.toLowerCase())
          ?.id
      : undefined,
  )
  const openTask = useTaskBoardRequest((state) => state.openTask)

  if (listedId === undefined) {
    return <span className={styles["report-task-id"]}>{props.id}</span>
  }
  return (
    <Button
      variant="outline"
      size="action"
      pressed="none"
      disabled={false}
      disclosure={{ kind: "dialog" }}
      className={styles["report-task-id-button"]}
      onClick={() => {
        openTask(listedId, "")
      }}
    >
      <Text
        element="span"
        size="action"
        tone="ink-soft"
        weight="normal"
        className={styles["report-task-id-text"]}
      >
        {props.id}
      </Text>
    </Button>
  )
}
