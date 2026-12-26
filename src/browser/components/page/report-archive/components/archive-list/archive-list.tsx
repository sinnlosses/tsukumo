// 保存した最終レポートの一覧の面。日ごとの行を新しい順に並べる。紙と舞台の配置には依存しない。
// 行の全体を押す口は中身の上に重ね、行の中の別のボタンはさらに上に置く。

import { type ReactElement, type ReactNode, useId } from "react"

import type { TaskEpic } from "../../../../../../shared/repository/task-summary.ts"
import type {
  ArchivedReportRow,
  ReportArchiveId,
} from "../../../../../../shared/session/report-archive.ts"
import { localTimeZoneId } from "../../../../../utils/clock.ts"
import { scrollWithinDocument } from "../../../../../utils/scroller.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { epicsOfTasks, matchedTaskId, type TaskEpicTable } from "../../domain/archive-filter.ts"
import styles from "./archive-list.module.css"
import { archiveDaysOf } from "./domain/archive-day-list.ts"

type ReadableArchiveRow = Extract<ArchivedReportRow, { readonly kind: "readable" }>

type RowActions = {
  /** `taskId` は印を付けるスライドのタスク。指さなければ空文字。 */
  readonly onOpen: (id: ReportArchiveId, taskId: string) => void
  readonly onFilterEpic: (epic: TaskEpic) => void
  readonly onFilterProject: (project: string) => void
  readonly onDelete: (row: ArchivedReportRow) => void
}

type ArchiveListProps = RowActions & {
  readonly rows: readonly ArchivedReportRow[]
  readonly epics: TaskEpicTable
  readonly word: string
  readonly openId: ReportArchiveId | "none"
  /** 見えるところへ送る行。 */
  readonly revealId: ReportArchiveId | "none"
  /** 行を転がす入れ物。狭い幅は文書が転がる。 */
  readonly scrolledBy: "list" | "document"
  /** 探す欄。 */
  readonly head: ReactNode
  /** 一覧の下の知らせ。 */
  readonly foot: ReactNode
  /** 消すのに失敗した1件。開けない行は自分で知らせる（読める1件は紙の下の帯が持つ）。 */
  readonly failedId?: ReportArchiveId
}

const REVEAL_ROW = {
  list: (row: HTMLLIElement | null) => revealRow(row, "first-scroller"),
  document: (row: HTMLLIElement | null) => revealRow(row, "document"),
} as const satisfies Record<ArchiveListProps["scrolledBy"], (row: HTMLLIElement | null) => void>

export function ArchiveList(props: ArchiveListProps): ReactElement {
  return (
    <div className={styles["list"]}>
      {props.head}
      {archiveDaysOf(props.rows, localTimeZoneId()).map((day) => (
        <section key={day.label} className={styles["days"]}>
          <Text
            element="h2"
            size="label"
            tone="ink-soft"
            weight="semibold"
            className={styles["day"] ?? ""}
          >
            {day.label}
          </Text>
          <ul className={styles["rows"]} data-archive-rows="">
            {day.rows.map(({ time, row }) => (
              <li
                key={row.id}
                {...(row.id === props.revealId ? { ref: REVEAL_ROW[props.scrolledBy] } : {})}
              >
                {row.kind === "readable" ? (
                  <ReadableRow
                    time={time}
                    row={row}
                    open={row.id === props.openId}
                    epics={epicsOfTasks(row.taskIds, props.epics)}
                    matched={matchedTaskId(row.taskIds, props.word)}
                    actions={props}
                  />
                ) : (
                  <div className={styles["row"]}>
                    <span className={styles["time"]}>{time}</span>
                    <span>開けません</span>
                    <Button
                      variant="ghost"
                      size="label"
                      pressed="none"
                      disabled={false}
                      disclosure={{ kind: "none" }}
                      className=""
                      onClick={() => props.onDelete(row)}
                    >
                      消す
                    </Button>
                    {row.id === props.failedId && (
                      <Text
                        element="span"
                        size="secondary"
                        tone="state-warn"
                        weight="normal"
                        className=""
                      >
                        消せませんでした
                      </Text>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {props.foot}
    </div>
  )
}

function revealRow(row: HTMLLIElement | null, upTo: "first-scroller" | "document"): void {
  if (row !== null) {
    scrollWithinDocument(row, { block: "nearest", behavior: "auto", upTo })
  }
}

/** 開いた行の結論は紙にあるので外す。複数のタスクを覆う1件だけは、開いていてもタスクの ID を残す。 */
function ReadableRow(props: {
  readonly time: string
  readonly row: ReadableArchiveRow
  readonly open: boolean
  readonly epics: readonly TaskEpic[]
  readonly matched: string
  readonly actions: RowActions
}): ReactElement {
  const { row, open, actions } = props
  const id = useId()
  const several = row.taskIds.length > 1
  const timeId = `${id}-time`
  const taskId = `${id}-task`
  const bodyId = `${id}-body`
  return (
    <div className={styles["row"]} data-archive-row={open ? "open" : "closed"}>
      <RowButton
        hover="container"
        current={open}
        className={styles["cover"] ?? ""}
        ariaLabelledBy={[timeId, ...(open || several ? [] : [taskId]), bodyId].join(" ")}
        onClick={() => actions.onOpen(row.id, several ? props.matched : "")}
      />
      <span className={styles["row-head"]}>
        <span id={timeId} className={styles["time"]}>
          {props.time}
        </span>
        {several &&
          row.taskIds.map((covered) => (
            <Button
              key={covered}
              variant="text-link"
              attributes={covered === props.matched ? { "data-matched": "" } : {}}
              size="label"
              pressed="none"
              disabled={false}
              disclosure={{ kind: "none" }}
              className={styles["task-button"] ?? ""}
              onClick={() => actions.onOpen(row.id, covered)}
            >
              {covered}
            </Button>
          ))}
        {!several && !open && (
          <span id={taskId} className={styles["task-id"]}>
            {row.taskIds[0]}
          </span>
        )}
      </span>
      {open ? (
        <span id={bodyId} className={styles["opened"]}>
          紙に開いている
        </span>
      ) : (
        <span id={bodyId}>{row.conclusion}</span>
      )}
      <span className={styles["chips"]}>
        {props.epics.map((epic) => (
          <Chip key={epic.id} label={epic.title} onPress={() => actions.onFilterEpic(epic)} />
        ))}
        <Chip label={row.project} onPress={() => actions.onFilterProject(row.project)} />
      </span>
    </div>
  )
}

function Chip(props: { readonly label: string; readonly onPress: () => void }): ReactElement {
  return (
    <Button
      variant="outline"
      size="label"
      pressed="none"
      disabled={false}
      disclosure={{ kind: "none" }}
      className={styles["chip"] ?? ""}
      onClick={props.onPress}
    >
      {props.label}
    </Button>
  )
}
