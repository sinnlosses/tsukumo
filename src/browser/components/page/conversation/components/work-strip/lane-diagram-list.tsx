// 「手順」の詳細のレーンの並び。レーンを開始の順に並べ、ピルに表示中の1本だけを開く。
// 開いたレーンは見出し・図・その直下の手元で、ほかはレーンの1行で、押すとピルの表示を替えて開く。
// 全部のレーンが決着してピルがどれも表示していないときは、どれも開かない。
// 押した1本だけを、ピルの表示を替えずに開く。

import type { ReactElement, ReactNode } from "react"

import { LANE_STATUS_LOOK } from "../../../../../domain/lane-view.ts"
import { Badge } from "../../../../ui/badge/badge.tsx"
import { ClickableCard } from "../../../../ui/clickable-card/clickable-card.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { WorkStripLane } from "./domain/lane-diagram.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import { handKeyOf } from "./domain/workflow-agent-hand.ts"
import { LaneMark } from "./lane-mark.tsx"
import { LaneRow, laneIdCharsOf } from "./lane-row.tsx"
import { OneRowDiagramView } from "./one-row-diagram-view.tsx"
import styles from "./work-strip.module.css"
import { WorkflowAgentHandBody } from "./workflow-agent-hand-body.tsx"

export function LaneDiagrams(props: {
  readonly lanes: readonly WorkStripLane[]
  readonly steps: WorkStripSteps
}): ReactElement {
  const idChars = laneIdCharsOf(props.lanes.map((lane) => lane.row))
  return (
    <>
      {props.lanes.map((lane) => (
        <LaneItem key={lane.taskId} lane={lane} steps={props.steps} idChars={idChars} />
      ))}
    </>
  )
}

function LaneItem(props: {
  readonly lane: WorkStripLane
  readonly steps: WorkStripSteps
  readonly idChars: number
}): ReactElement {
  const { lane, steps, idChars } = props
  const { view, row } = lane
  if (view.kind === "folded") {
    return (
      <div className={styles["workflow-diagram-folded"]} data-lane={lane.taskId}>
        <ClickableCard
          label={`${row.taskId} ${row.title}、${LANE_STATUS_LOOK[row.status].label}`}
          tone="plain"
          onClick={() => {
            if (view.press === "pick") {
              steps.onPickLane(lane.taskId)
            } else {
              steps.onOpenRun(lane.scope.run)
            }
          }}
          className=""
        >
          <LaneRow row={row} idChars={idChars} />
        </ClickableCard>
      </div>
    )
  }
  const chosen = view.hand?.chosen === true ? view.hand.owner : undefined
  return (
    <section
      aria-label={`${lane.taskId} の図`}
      className={styles["workflow-diagram"]}
      data-lane={lane.taskId}
      data-open-lane="true"
    >
      <LaneHead lane={lane} shown={view.shown} />
      <OneRowDiagramView
        diagram={view.diagram}
        {...(chosen === undefined ? {} : { selected: chosen })}
        onAgentPress={(index) => {
          steps.onAgentPress(lane.scope.run, index)
        }}
        onMainPress={(first) => {
          steps.onMainPress(lane.scope.run, first)
        }}
        onUnfold={(groupKey) => {
          steps.onUnfoldColumn(lane.scope, groupKey)
        }}
      />
      {view.hand !== undefined && (
        <WorkflowAgentHandBody key={handKeyOf(view.hand.owner)} hand={view.hand} />
      )}
    </section>
  )
}

function LaneHead(props: { readonly lane: WorkStripLane; readonly shown: boolean }): ReactNode {
  const { row } = props.lane
  return (
    <span className={styles["work-strip-lane-head"]}>
      <LaneMark mark={row.mark} />
      <Badge tone="neutral" className={styles["work-strip-lane-id"]}>
        {row.taskId}
      </Badge>
      <Text
        element="span"
        size="secondary"
        tone="ink"
        weight="semibold"
        className={styles["workflow-diagram-name"]}
      >
        {row.title}
      </Text>
      {props.shown && (
        <Badge tone="accent" className="">
          ピルに表示中
        </Badge>
      )}
      {row.status === "stopped" && row.role !== "" && (
        <Text
          element="span"
          size="label"
          tone="state-ng"
          weight="normal"
          className={styles["work-strip-lane-stop"]}
        >
          {row.role}
        </Text>
      )}
      <Text
        element="span"
        size="label"
        tone="ink-quiet"
        weight="normal"
        className={styles["work-strip-lane-position"]}
      >
        {row.position}
      </Text>
    </span>
  )
}
