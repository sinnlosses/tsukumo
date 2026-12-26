// `TaskGraph`（タスクの依存図）を Markdown に戻さず直接描く。
// 記録から読むのは書き手の ID と依存の対だけで、題・属性・状態の印は描くたびにタスクの保存先の一覧から引く。
// DOM は1つで、札の格子・列の形・積む形の切り替えは task-graph-leaf.css が器の幅と配置の種類で決める。

import type { CSSProperties, ReactElement } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { ClickableCard } from "../../../components/ui/clickable-card/clickable-card.tsx"
import { Surface } from "../../../components/ui/surface/surface.tsx"
import { Text, type TextTone } from "../../../components/ui/text/text.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { useSession } from "../../../stores/session.ts"
import { useTaskBoardRequest } from "../../../stores/task-board-request.ts"
import {
  TASK_GRAPH_METRICS,
  type PlacedCard,
  type TaskGraphCard,
  type TaskGraphLayout,
  taskGraphLayoutOf,
} from "../domain/task-graph-layout.ts"
import { type TaskMarkRole, type TaskView, taskViewOf } from "../domain/task-mark.ts"
import { reportExportMark } from "../report-export-copy.ts"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type PlacedGraphCard = TaskGraphCard | PlacedCard

type TaskGraphColumn = {
  readonly cards: readonly PlacedGraphCard[]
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

/** 通り道の線の角の丸みの半径（rem）。最も内側の通り道でも、丸めた角が矢じりの根元より左に収まる。 */
const TRACK_CORNER = 0.375

export function TaskGraphLeaf(props: {
  readonly part: A2uiReportPart<"TaskGraph">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  const tasks = useSession((session) => session.state.tasks)
  const openTask = useTaskBoardRequest((state) => state.openTask)
  const layout = taskGraphLayoutOf(part, (id) => taskViewOf(tasks, id).kind === "listed")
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
              {column.exits.length > 0 && layout.kind === "columns" && (
                <ColumnEdges exits={column.exits} height={layout.height} />
              )}
            </div>
          ))}
          {layout.kind === "tracks" && <TrackEdges layout={layout} />}
        </div>
      </div>
    </FoldedLeafFrame>
  )
}

function TaskSlot(props: {
  readonly card: PlacedGraphCard
  readonly view: TaskView
  readonly onOpen: (id: string) => void
}): ReactElement {
  const { card, view } = props
  const body = <TaskCardBody card={card} view={view} />
  return (
    <div
      role="listitem"
      className={styles["task-graph-slot"]}
      data-task-graph-merge={"merging" in card && card.merging ? "" : undefined}
      data-task-graph-bare={view.kind === "listed" ? undefined : ""}
      style={slotStyleOf(card)}
      {...reportExportMark.controls}
    >
      {view.kind === "listed" ? (
        <ClickableCard
          label={cardLabelOf(card.id, view)}
          tone="plain"
          radius="md"
          onClick={() => {
            props.onOpen(view.id)
          }}
          className={styles["task-graph-card"]}
        >
          {body}
        </ClickableCard>
      ) : (
        <Surface
          tone="surface"
          space="sm"
          radius="md"
          shadow="none"
          className={styles["task-graph-card"]}
        >
          {body}
        </Surface>
      )}
    </div>
  )
}

function slotStyleOf(card: PlacedGraphCard): CSSProperties | undefined {
  return "top" in card
    ? {
        "--task-graph-top": `${String(card.top)}rem`,
        "--task-graph-slot-height": `${String(card.height)}rem`,
      }
    : undefined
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
function ColumnEdges(props: {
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
          <polygon points={arrowHeadOf(width, exit.to)} />
        </g>
      ))}
    </svg>
  )
}

/** 通り道の帯の矢印。座標は rem で、`viewBox` を帯の幅と図の高さに合わせて縦横の倍率をそろえる。 */
function TrackEdges(props: {
  readonly layout: Extract<TaskGraphLayout, { readonly kind: "tracks" }>
}): ReactElement {
  const { trackWidth, height, routes } = props.layout
  const end = trackWidth - ARROW_HEAD.length
  return (
    <svg
      className={styles["task-graph-edges"]}
      viewBox={`0 0 ${String(trackWidth)} ${String(height)}`}
      aria-hidden="true"
    >
      {routes.map(({ x, from, to }) => {
        const corner = Math.min(TRACK_CORNER, (to - from) / 2)
        return (
          <g key={`${String(from)}:${String(to)}`}>
            <path
              d={`M${String(trackWidth)} ${String(from)} H${String(x + corner)} Q${String(x)} ${String(from)} ${String(x)} ${String(from + corner)} V${String(to - corner)} Q${String(x)} ${String(to)} ${String(x + corner)} ${String(to)} H${String(end)}`}
            />
            <polygon points={arrowHeadOf(trackWidth, to)} />
          </g>
        )
      })}
    </svg>
  )
}

/** 先端が `(tip, y)` で右を向く矢じり。 */
function arrowHeadOf(tip: number, y: number): string {
  const base = tip - ARROW_HEAD.length
  return `${String(tip)},${String(y)} ${String(base)},${String(y - ARROW_HEAD.halfWidth)} ${String(base)},${String(y + ARROW_HEAD.halfWidth)}`
}

function columnsOf(layout: TaskGraphLayout): readonly TaskGraphColumn[] {
  return layout.kind === "columns"
    ? layout.columns
    : layout.columns.map((cards) => ({ cards, exits: [] }))
}

/** 矢印で描く形の寸法。札の格子では読まれない。 */
function boardStyleOf(layout: TaskGraphLayout): CSSProperties {
  switch (layout.kind) {
    case "cards":
      return {}
    case "columns":
      return {
        "--task-graph-columns": String(layout.columns.length),
        "--task-graph-height": `${String(layout.height)}rem`,
        "--task-graph-gap": `${String(TASK_GRAPH_METRICS.columnGap)}rem`,
      }
    case "tracks":
      return {
        "--task-graph-height": `${String(layout.height)}rem`,
        "--task-graph-track-width": `${String(layout.trackWidth)}rem`,
      }
  }
}

function cardLabelOf(id: string, view: Extract<TaskView, { readonly kind: "listed" }>): string {
  return [id, view.mark?.label ?? "", view.summary, view.attributes]
    .filter((word) => word !== "")
    .join(" ")
}
