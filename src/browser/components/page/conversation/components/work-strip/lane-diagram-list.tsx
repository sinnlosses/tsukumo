// 「手順」の詳細のレーンの図。レーンを開始の順に縦に重ね、レーンごとに見出し（状態・タスク ID・題・エージェントの数・経過）と図を置き、
// 最下部に選んだエージェントの手元を1つ置く。決着して畳んだレーンは見出し1行で、押すと開く。

import type { ReactElement, ReactNode } from "react"

import { LANE_STATUS_LOOK } from "../../../../../domain/lane-view.ts"
import { Badge } from "../../../../ui/badge/badge.tsx"
import { ClickableCard } from "../../../../ui/clickable-card/clickable-card.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { WorkStripLane, WorkStripLaneHand } from "./domain/lane-diagram.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import { LaneMark } from "./lane-mark.tsx"
import styles from "./work-strip.module.css"
import { WorkflowAgentHandBody } from "./workflow-agent-hand-body.tsx"
import { CountBadges, DiagramStage } from "./workflow-diagram-list.tsx"

const NO_MAIN_BOXES = {} as const

export function LaneDiagrams(props: {
  readonly lanes: readonly WorkStripLane[]
  readonly hand?: WorkStripLaneHand
  readonly steps: WorkStripSteps
}): ReactElement {
  const { hand, steps } = props
  return (
    <>
      {props.lanes.map((lane) => (
        <LaneItem
          key={lane.taskId}
          lane={lane}
          {...(hand !== undefined && hand.run === lane.scope.run ? { hand } : {})}
          steps={steps}
        />
      ))}
      {hand !== undefined && (
        <div className={styles["work-strip-lane-hand"]}>
          <WorkflowAgentHandBody
            key={`${hand.run}-${hand.hand.owner.kind === "agent" ? String(hand.hand.owner.index) : "prelude"}`}
            hand={hand.hand}
          />
        </div>
      )}
    </>
  )
}

function LaneItem(props: {
  readonly lane: WorkStripLane
  readonly hand?: WorkStripLaneHand
  readonly steps: WorkStripSteps
}): ReactElement {
  const { lane, steps } = props
  const { view } = lane
  if (view.kind === "folded") {
    return (
      <div className={styles["workflow-diagram-folded"]} data-lane={lane.taskId}>
        <ClickableCard
          label={`${lane.taskId} ${lane.title}、${LANE_STATUS_LOOK[lane.status].label}`}
          tone="plain"
          onClick={() => {
            steps.onOpenRun(lane.scope.run)
          }}
          className=""
        >
          <LaneHead lane={lane} />
        </ClickableCard>
      </div>
    )
  }
  const chosen = props.hand?.hand.chosen === true ? props.hand.hand.owner : undefined
  return (
    <section
      aria-label={`${lane.taskId} の図`}
      className={styles["workflow-diagram"]}
      data-lane={lane.taskId}
    >
      <LaneHead lane={lane} />
      <DiagramStage
        taskId={lane.scope.run}
        scope={lane.scope}
        diagram={view.diagram}
        mainBoxes={NO_MAIN_BOXES}
        columnDurations={view.columnDurations}
        finished={view.finished}
        {...(view.planCurrentKey === undefined ? {} : { planCurrentKey: view.planCurrentKey })}
        {...(chosen === undefined ? {} : { selected: chosen })}
        steps={steps}
      />
    </section>
  )
}

function LaneHead(props: { readonly lane: WorkStripLane }): ReactNode {
  const { lane } = props
  const look = LANE_STATUS_LOOK[lane.status]
  return (
    <span className={styles["work-strip-lane-head"]}>
      <LaneMark mark={look.mark} />
      <Badge tone="neutral" className={styles["work-strip-lane-id"]}>
        {lane.taskId}
      </Badge>
      <Text
        element="span"
        size="secondary"
        tone="ink"
        weight="semibold"
        className={styles["workflow-diagram-name"]}
      >
        {lane.title}
      </Text>
      {lane.status === "running" ? (
        <CountBadges counts={lane.counts} />
      ) : (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="normal"
          className={styles["work-strip-lane-state"]}
        >
          {look.label}
        </Text>
      )}
      {lane.elapsed !== "" && (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="normal"
          className={styles["work-strip-lane-elapsed"]}
        >
          {look.settled ? "所要" : "経過"} {lane.elapsed}
        </Text>
      )}
    </span>
  )
}
