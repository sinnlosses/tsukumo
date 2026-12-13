// 「手順」の全体の詳細の頭に置く、ワークフロースクリプトの図。列はフェーズ、箱はエージェント1つ。
// 箱・印・件数・札は `ui/` の部品で描き、自前で描くのは矢印と始まりの点の SVG と、箱を列に置く並びだけ。
// 矢印の座標は箱を置いたあとに `[data-diagram-end]` の矩形を測って決める（DOM を読むのは `useWorkflowArrowPaths` の1か所）。

import { type ReactElement, useId } from "react"

import type { TaskId } from "../../../../../../shared/session-driver/task-id.ts"
import { formatElapsed } from "../../../../../../shared/utils/elapsed-time.ts"
import { Badge } from "../../../../ui/badge/badge.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { ClickableCard } from "../../../../ui/clickable-card/clickable-card.tsx"
import { ChevronLeftIcon } from "../../../../ui/icon/icon.tsx"
import { StatusDot } from "../../../../ui/status-dot/status-dot.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { WorkflowDiagramBoxState } from "../../domain/workflow-box-state.ts"
import { type DiagramScope, MAIN_DIAGRAM_SCOPE } from "../../stores/work-strip-step-list.ts"
import type {
  WorkStripMainBox,
  WorkStripMainBoxes,
  WorkStripSteps,
  WorkStripWorkflow,
} from "./domain/work-strip-step-list.ts"
import type { WorkflowHandOwner } from "./domain/workflow-agent-hand.ts"
import { leadOf, stepTracksOf } from "./domain/workflow-diagram-grid.ts"
import {
  columnHeadsOf,
  hasStartPoint,
  showsPrelude,
  type StageColumn,
  stageColumnsOf,
} from "./domain/workflow-diagram-placement.ts"
import {
  type WorkflowAgentCount,
  workflowBoxLabelOf,
  workflowBoxNoteOf,
  workflowDiagramEndKeyOf,
  type WorkflowSpanTick,
  workflowSpanScaleOf,
} from "./domain/workflow-diagram-view.ts"
import type {
  WorkflowDiagram,
  WorkflowDiagramArrowKind,
  WorkflowDiagramBox,
} from "./domain/workflow-diagram.ts"
import { useWorkflowArrowPaths } from "./hooks/use-workflow-arrow-path.ts"
import styles from "./work-strip.module.css"
import { WorkflowAgentHandBody } from "./workflow-agent-hand-body.tsx"
import { WorkflowMainBox, WorkflowPrelude } from "./workflow-main-box.tsx"

type BoxTone = "plain" | "accent" | "danger" | "dashed"

const BOX_TONE = {
  running: "accent",
  failed: "danger",
  waiting: "dashed",
  done: "plain",
  stopped: "plain",
} satisfies Record<WorkflowDiagramBoxState, BoxTone>

const DOT_TONE = {
  running: "accent",
  done: "ok",
  failed: "ng",
  waiting: "neutral",
  stopped: "neutral",
} as const satisfies Record<WorkflowDiagramBoxState, "accent" | "ok" | "ng" | "neutral">

const COUNT_TONE = {
  running: "accent",
  done: "ok",
  failed: "ng",
  waiting: "neutral",
  stopped: "warn",
} as const satisfies Record<WorkflowDiagramBoxState, "accent" | "ok" | "ng" | "neutral" | "warn">

const ARROW_MARKER = {
  sentBack: "back",
  toRunning: "live",
  toWaiting: "quiet",
  settled: "quiet",
  toUpcoming: "quiet",
} as const satisfies Record<WorkflowDiagramArrowKind, "back" | "live" | "quiet">

/** ワークフロースクリプトの図を新しい順に並べる。無ければ何も出さない。 */
export function WorkflowDiagrams(props: {
  readonly workflows: readonly WorkStripWorkflow[]
  readonly steps: WorkStripSteps
}): ReactElement {
  const { steps } = props
  return (
    <>
      {props.workflows.map((workflow) => (
        <WorkflowItem key={workflow.taskId} workflow={workflow} steps={steps} />
      ))}
    </>
  )
}

/** 状態ごとのエージェントの数の札。 */
export function CountBadges(props: {
  readonly counts: readonly WorkflowAgentCount[]
}): ReactElement {
  return (
    <span className={styles["workflow-diagram-counts"]}>
      {props.counts.map((count) => (
        <Badge key={count.state} tone={COUNT_TONE[count.state]} className="">
          {count.label}
        </Badge>
      ))}
    </span>
  )
}

/** 図の器。列・箱・矢印を置く。`scope` は畳みの開閉を覚える図の単位。 */
export function DiagramStage(props: {
  readonly taskId: TaskId
  readonly scope: DiagramScope
  readonly diagram: WorkflowDiagram
  readonly mainBoxes: WorkStripMainBoxes
  readonly columnDurations: ReadonlyMap<string, string>
  readonly finished: boolean
  readonly planCurrentKey?: string
  readonly selected?: WorkflowHandOwner
  readonly steps: WorkStripSteps
}): ReactElement {
  const { diagram, steps, taskId, scope } = props
  const { ref, paths } = useWorkflowArrowPaths(diagram)
  const markerId = useId()
  const hasStart = hasStartPoint(diagram)
  const prelude = showsPrelude(diagram) ? props.mainBoxes.prelude : undefined
  const lead = leadOf(diagram, prelude !== undefined)
  const stageColumns = stageColumnsOf(diagram, {
    leadCount: lead.count,
    finished: props.finished,
    ...(props.planCurrentKey === undefined ? {} : { planCurrentKey: props.planCurrentKey }),
    ...(props.mainBoxes.landingKey === undefined ? {} : { landingKey: props.mainBoxes.landingKey }),
    ...(props.mainBoxes.landing === undefined ? {} : { landing: props.mainBoxes.landing }),
    ...(props.selected === undefined ? {} : { selected: props.selected }),
  })
  return (
    <div
      ref={ref}
      className={styles["workflow-diagram-stage"]}
      data-has-start={hasStart}
      style={{
        "--diagram-tracks": stepTracksOf(diagram),
        "--diagram-lead": lead.tracks,
        "--lead-folded-col": String(lead.foldedColumn),
      }}
    >
      <svg aria-hidden="true" className={styles["workflow-diagram-arrows"]}>
        <defs>
          {(["back", "live", "quiet"] as const).map((marker) => (
            <marker
              key={marker}
              id={`${markerId}-${marker}`}
              markerUnits="userSpaceOnUse"
              viewBox="0 0 6 6"
              refX="0"
              refY="3"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
              className={styles["workflow-diagram-marker"]}
              data-marker={marker}
            >
              <path d="M0 0 L6 3 L0 6 z" />
            </marker>
          ))}
        </defs>
        {paths.map((path) => (
          <path
            key={path.key}
            d={path.d}
            className={styles["workflow-diagram-arrow"]}
            data-arrow={path.kind}
            markerEnd={`url(#${markerId}-${ARROW_MARKER[path.kind]})`}
          />
        ))}
      </svg>
      {hasStart && (
        <svg
          aria-hidden="true"
          viewBox="0 0 10 10"
          className={styles["workflow-diagram-start"]}
          data-diagram-end="start"
        >
          <circle cx="5" cy="5" r="5" />
        </svg>
      )}
      {prelude !== undefined && (
        <WorkflowPrelude
          box={prelude}
          pressed={props.selected?.kind === "prelude"}
          onPress={() => {
            steps.onPreludePress(taskId)
          }}
        />
      )}
      {diagram.foldedPhases !== undefined && (
        <div className={styles["workflow-diagram-folded-column"]}>
          <div data-diagram-end="folded">
            <ClickableCard
              label={`済んだ ${String(diagram.foldedPhases.count)} フェーズ`}
              tone="plain"
              onClick={() => {
                steps.onUnfoldPhases(scope)
              }}
              className=""
            >
              <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
                済んだ {String(diagram.foldedPhases.count)} フェーズ
              </Text>
            </ClickableCard>
          </div>
        </div>
      )}
      {diagram.refoldable !== undefined && (
        <div className={styles["workflow-diagram-folded-column"]}>
          <Button
            variant="secondary"
            size="label"
            pressed="none"
            disabled={false}
            ariaLabel={`済んだ ${String(diagram.refoldable.count)} フェーズを畳む`}
            disclosure={{ kind: "none" }}
            className=""
            onClick={() => {
              steps.onFoldPhases(scope)
            }}
          >
            <ChevronLeftIcon />
            畳む
          </Button>
        </div>
      )}
      {stageColumns.map((stageColumn) => (
        <Column
          key={stageColumn.column.key}
          taskId={taskId}
          scope={scope}
          stageColumn={stageColumn}
          columnDurations={props.columnDurations}
          finished={props.finished}
          steps={steps}
          {...(props.planCurrentKey === undefined ? {} : { planCurrentKey: props.planCurrentKey })}
        />
      ))}
      {paths.flatMap((path) =>
        path.labelAt === undefined
          ? []
          : [
              <span
                key={`label-${path.key}`}
                className={styles["workflow-diagram-arrow-label"]}
                style={{
                  "--arrow-label-x": `${String(path.labelAt.x)}px`,
                  "--arrow-label-y": `${String(path.labelAt.y)}px`,
                }}
              >
                <Text element="span" size="label" tone="state-warn" weight="normal" className="">
                  差し戻し
                </Text>
              </span>,
            ],
      )}
    </div>
  )
}

function WorkflowItem(props: {
  readonly workflow: WorkStripWorkflow
  readonly steps: WorkStripSteps
}): ReactElement {
  const { workflow, steps } = props
  const { view } = workflow
  if (view.kind === "folded") {
    const label = [workflow.name, `エージェント ${String(view.agentCount)} 件`, view.duration]
      .filter((part) => part !== "")
      .join("、")
    return (
      <div className={styles["workflow-diagram-folded"]}>
        <ClickableCard
          label={label}
          tone="plain"
          onClick={() => {
            steps.onOpenRun(workflow.taskId)
          }}
          className=""
        >
          <span className={styles["workflow-diagram-row"]}>
            <Text
              element="span"
              size="secondary"
              tone="ink"
              weight="semibold"
              className={styles["workflow-diagram-name"]}
            >
              {workflow.name}
            </Text>
            <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
              エージェント {String(view.agentCount)} 件
            </Text>
            {view.duration !== "" && (
              <Text
                element="span"
                size="label"
                tone="ink-quiet"
                weight="normal"
                className={styles["workflow-diagram-time"]}
              >
                {view.duration}
              </Text>
            )}
          </span>
        </ClickableCard>
      </div>
    )
  }
  return (
    <section aria-label={`${workflow.name} の図`} className={styles["workflow-diagram"]}>
      <p className={styles["workflow-diagram-head"]}>
        <Text
          element="span"
          size="secondary"
          tone="ink"
          weight="semibold"
          className={styles["workflow-diagram-name"]}
        >
          {workflow.name}
        </Text>
        <CountBadges counts={workflow.counts} />
      </p>
      <DiagramStage
        taskId={workflow.taskId}
        scope={MAIN_DIAGRAM_SCOPE}
        diagram={view.diagram}
        mainBoxes={view.mainBoxes}
        columnDurations={view.columnDurations}
        finished={view.finished}
        {...(view.planCurrentKey === undefined ? {} : { planCurrentKey: view.planCurrentKey })}
        selected={view.hand?.chosen === true ? view.hand.owner : undefined}
        steps={steps}
      />
      {view.hand !== undefined && (
        <WorkflowAgentHandBody key={handKeyOf(view.hand.owner)} hand={view.hand} />
      )}
    </section>
  )
}

/** 手元の鍵。選んだ箱が替わると手元の開いた状態を畳み直す。 */
function handKeyOf(owner: WorkflowHandOwner): string {
  return owner.kind === "agent" ? `agent-${String(owner.index)}` : "prelude"
}

function Column(props: {
  readonly taskId: TaskId
  readonly scope: DiagramScope
  readonly stageColumn: StageColumn<WorkStripMainBox>
  readonly columnDurations: ReadonlyMap<string, string>
  readonly finished: boolean
  readonly planCurrentKey?: string
  readonly steps: WorkStripSteps
}): ReactElement {
  const { stageColumn, steps, taskId, scope } = props
  const { column, keys } = stageColumn
  const upcomingEnd = workflowDiagramEndKeyOf({ kind: "upcoming", column: column.key })
  return (
    <>
      {columnHeadsOf(stageColumn, props.columnDurations, props.planCurrentKey).map((head) => (
        <p
          key={head.key}
          className={styles["workflow-diagram-column-head"]}
          data-current={head.current}
          style={{ "--step-start": String(head.start) }}
        >
          <Text
            element="span"
            size="label"
            tone={head.current ? "ink" : "ink-quiet"}
            weight={head.current ? "semibold" : "normal"}
            className={styles["workflow-diagram-name"]}
          >
            {head.name}
          </Text>
          <Text
            element="span"
            size="label"
            tone="ink-quiet"
            weight="normal"
            className={styles["workflow-diagram-head-time"]}
          >
            {head.duration}
          </Text>
        </p>
      ))}
      <div
        className={styles["workflow-diagram-column"]}
        style={{
          "--step-start": String(stageColumn.start),
          "--step-span": String(keys.length),
        }}
      >
        {stageColumn.body === "landing" && stageColumn.landing !== undefined ? (
          <WorkflowMainBox
            name="マージ"
            box={stageColumn.landing}
            endKey={upcomingEnd}
            current={stageColumn.reachedEnd}
          />
        ) : column.kind === "upcoming" ? (
          <div data-diagram-end={upcomingEnd} data-current={stageColumn.reachedEnd}>
            <Surface
              tone="surface"
              space="sm"
              radius="lg"
              shadow="none"
              className={styles["workflow-diagram-upcoming"]}
            >
              <span className={styles["workflow-diagram-upcoming-text"]}>
                <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
                  {column.name}
                </Text>
                <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
                  {stageColumn.upcomingNote}
                </Text>
              </span>
            </Surface>
          </div>
        ) : (
          <>
            {column.boxes.map((box) => (
              <AgentBox
                key={box.index}
                box={box}
                scale={workflowSpanScaleOf(box.state, keys, props.finished, props.planCurrentKey)}
                pressed={box.index === stageColumn.selectedIndex}
                onPress={() => {
                  steps.onAgentPress(taskId, box.index)
                }}
              />
            ))}
            {column.others !== undefined && (
              <div
                data-diagram-end={workflowDiagramEndKeyOf({ kind: "others", column: column.key })}
              >
                <ClickableCard
                  label={`ほか ${String(column.others.count)} 件`}
                  tone="plain"
                  onClick={() => {
                    steps.onUnfoldColumn(scope, column.key)
                  }}
                  className=""
                >
                  <Text element="span" size="label" tone="ink-quiet" weight="normal" className="">
                    ほか {String(column.others.count)} 件
                  </Text>
                </ClickableCard>
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}

const SCALE_MARK = { done: "✓", now: "いま", next: "" } as const

function AgentBox(props: {
  readonly box: WorkflowDiagramBox
  readonly scale: readonly WorkflowSpanTick[]
  readonly pressed: boolean
  readonly onPress: () => void
}): ReactElement {
  const { box } = props
  const note = workflowBoxNoteOf(box)
  const typeName = box.hidesType ? undefined : box.typeName
  const label = workflowBoxLabelOf(box)
  return (
    <div data-diagram-end={workflowDiagramEndKeyOf({ kind: "agent", index: box.index })}>
      <ClickableCard
        label={label}
        tone={BOX_TONE[box.state]}
        pressed={props.pressed}
        onClick={props.onPress}
        className=""
      >
        <span className={styles["workflow-diagram-row"]}>
          <StatusDot tone={DOT_TONE[box.state]} label={label} />
          <span title={box.name} className={styles["workflow-diagram-name"]}>
            <Text element="span" size="label" tone="ink" weight="semibold" className="">
              {box.name}
            </Text>
          </span>
          {box.elapsedMs !== undefined && (
            <Text
              element="span"
              size="label"
              tone="ink-quiet"
              weight="normal"
              className={styles["workflow-diagram-time"]}
            >
              {formatElapsed(Math.round(box.elapsedMs / 1000))}
            </Text>
          )}
        </span>
        {(typeName !== undefined || note !== "") && (
          <span className={styles["workflow-diagram-row"]}>
            {typeName !== undefined && (
              <Badge tone="neutral" className="">
                {typeName}
              </Badge>
            )}
            {note !== "" && (
              <Text
                element="span"
                size="label"
                tone={box.state === "failed" ? "state-ng" : "ink-quiet"}
                weight="normal"
                className={styles["workflow-diagram-note"]}
              >
                {note}
              </Text>
            )}
          </span>
        )}
        {props.scale.length > 0 && (
          <span
            className={styles["workflow-diagram-scale"]}
            style={{ "--scale-steps": String(props.scale.length) }}
          >
            {props.scale.map((tick) => (
              <span
                key={tick.key}
                className={styles["workflow-diagram-tick"]}
                data-tick={tick.state}
              >
                <span className={styles["workflow-diagram-tick-bar"]} />
                <Text
                  element="span"
                  size="label"
                  tone={tick.state === "now" ? "accent" : "ink-quiet"}
                  weight="normal"
                  className={styles["workflow-diagram-name"]}
                >
                  {SCALE_MARK[tick.state]}
                </Text>
              </span>
            ))}
          </span>
        )}
      </ClickableCard>
    </div>
  )
}
