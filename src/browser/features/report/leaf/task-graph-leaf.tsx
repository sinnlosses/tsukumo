// `TaskGraph`（タスクの依存図）を Markdown に戻さず直接描く。
// 記録から読むのは書き手の ID と依存の対だけで、題・属性・状態の印は描くたびにタスクの置き場の一覧から引く。
// DOM は1つで、札の格子と列と矢印の切り替えは task-graph-leaf.css が器の幅と配置の種類で決める。

import type { CSSProperties, ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import { ClickableCard } from "../../../components/ui/clickable-card/clickable-card.tsx"
import { Surface } from "../../../components/ui/surface/surface.tsx"
import { Text, type TextTone } from "../../../components/ui/text/text.tsx"
import { useSession } from "../../../stores/session.ts"
import { useTaskBoardRequest } from "../../../stores/task-board-request.ts"
import {
  TASK_GRAPH_METRICS,
  type TaskGraphCard,
  type TaskGraphLayout,
  taskGraphLayoutOf,
} from "../domain/task-graph-layout.ts"
import { type TaskMarkRole, type TaskView, taskViewOf } from "../domain/task-mark.ts"
import { reportExportMark } from "../report-export-copy.ts"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type TaskGraphColumn = {
  readonly cards: readonly (TaskGraphCard & { readonly top?: number })[]
  readonly exits: readonly { readonly from: number; readonly to: number }[]
}

const MARK_TONES = {
  ok: "state-ok",
  warn: "state-warn",
  emphasis: "accent",
  quiet: "ink-quiet",
} as const satisfies Record<TaskMarkRole, TextTone>

/** 矢じりの長さと半分の幅（rem）。 */
const ARROW_HEAD = { length: 0.4375, halfWidth: 0.25 } as const

export function TaskGraphLeaf(props: {
  readonly part: A2uiReportComponent
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  const tasks = useSession((session) => session.state.tasks)
  const openTask = useTaskBoardRequest((state) => state.openTask)
  if (part.component !== "TaskGraph") {
    return <></>
  }
  const layout = taskGraphLayoutOf(part)
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["task-graph"]}>
        <div
          role="list"
          className={styles["task-graph-board"]}
          data-task-graph={layout.kind}
          style={boardStyleOf(layout)}
        >
          {columnsOf(layout).map((column) => (
            <div
              key={column.cards.map((card) => card.id).join(" ")}
              className={styles["task-graph-column"]}
            >
              {column.cards.map((card) => (
                <TaskSlot
                  key={card.id}
                  card={card}
                  view={taskViewOf(tasks, card.id)}
                  onOpen={(id) => {
                    openTask(id, "")
                  }}
                />
              ))}
              {column.exits.length > 0 && layout.kind === "arrows" && (
                <TaskEdges exits={column.exits} height={layout.height} />
              )}
            </div>
          ))}
        </div>
      </div>
    </FoldedLeafFrame>
  )
}

function TaskSlot(props: {
  readonly card: TaskGraphCard & { readonly top?: number }
  readonly view: TaskView
  readonly onOpen: (id: string) => void
}): ReactElement {
  const { card, view } = props
  const body = <TaskCardBody card={card} view={view} />
  return (
    <div
      role="listitem"
      className={styles["task-graph-slot"]}
      style={card.top === undefined ? undefined : { "--task-graph-top": `${String(card.top)}rem` }}
      {...reportExportMark.controls}
    >
      {view.kind === "listed" ? (
        <ClickableCard
          label={cardLabelOf(card.id, view)}
          tone="plain"
          onClick={() => {
            props.onOpen(view.id)
          }}
          className={styles["task-graph-card"]}
        >
          {body}
        </ClickableCard>
      ) : (
        <Surface
          element="div"
          tone="surface"
          space="sm"
          radius="lg"
          shadow="none"
          className={styles["task-graph-card"]}
        >
          {body}
        </Surface>
      )}
    </div>
  )
}

function TaskCardBody(props: {
  readonly card: TaskGraphCard
  readonly view: TaskView
}): ReactElement {
  const { card, view } = props
  const mark = view.kind === "listed" ? view.mark : undefined
  return (
    <>
      <div className={styles["task-graph-head"]}>
        <Text
          element="span"
          size="label"
          tone="ink-soft"
          weight="inherit"
          className={styles["task-graph-id"]}
        >
          {card.id}
        </Text>
        {mark !== undefined && (
          <Text
            element="span"
            size="label"
            tone={MARK_TONES[mark.role]}
            weight="inherit"
            className=""
          >
            {`${mark.symbol} ${mark.label}`}
          </Text>
        )}
      </div>
      {view.kind === "listed" && (
        <Text
          element="p"
          size="inherit"
          tone="ink"
          weight="inherit"
          className={styles["task-graph-title"]}
        >
          {view.summary}
        </Text>
      )}
      {view.kind === "listed" && view.attributes !== "" && (
        <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
          {view.attributes}
        </Text>
      )}
      {card.after.length > 0 && (
        <Text
          element="p"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["task-graph-after"]}
        >
          {`先に済ませる: ${card.after.join("・")}`}
        </Text>
      )}
    </>
  )
}

/** 次の列への矢印。座標は rem で、`viewBox` を溝の幅と図の高さに合わせて縦横の倍率をそろえる。 */
function TaskEdges(props: {
  readonly exits: TaskGraphColumn["exits"]
  readonly height: number
}): ReactElement {
  const width = TASK_GRAPH_METRICS.columnGap
  const end = width - ARROW_HEAD.length
  const middle = end / 2
  return (
    <svg
      className={styles["task-graph-edges"]}
      viewBox={`0 0 ${String(width)} ${String(props.height)}`}
      aria-hidden="true"
    >
      {props.exits.map((exit) => (
        <g key={`${String(exit.from)}:${String(exit.to)}`}>
          <path
            d={`M0 ${String(exit.from)} C${String(middle)} ${String(exit.from)} ${String(middle)} ${String(exit.to)} ${String(end)} ${String(exit.to)}`}
          />
          <polygon
            points={`${String(width)},${String(exit.to)} ${String(end)},${String(exit.to - ARROW_HEAD.halfWidth)} ${String(end)},${String(exit.to + ARROW_HEAD.halfWidth)}`}
          />
        </g>
      ))}
    </svg>
  )
}

function columnsOf(layout: TaskGraphLayout): readonly TaskGraphColumn[] {
  return layout.kind === "arrows"
    ? layout.columns
    : layout.columns.map((cards) => ({ cards, exits: [] }))
}

/** 列と矢印の形の寸法。札の格子では読まれない。 */
function boardStyleOf(layout: TaskGraphLayout): CSSProperties {
  if (layout.kind === "cards") {
    return {}
  }
  return {
    "--task-graph-columns": String(layout.columns.length),
    "--task-graph-height": `${String(layout.height)}rem`,
    "--task-graph-gap": `${String(TASK_GRAPH_METRICS.columnGap)}rem`,
    "--task-graph-card-height": `${String(TASK_GRAPH_METRICS.cardHeight)}rem`,
  }
}

function cardLabelOf(id: string, view: Extract<TaskView, { readonly kind: "listed" }>): string {
  return [id, view.mark?.label ?? "", view.summary, view.attributes]
    .filter((word) => word !== "")
    .join(" ")
}
