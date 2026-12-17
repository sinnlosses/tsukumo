// 「手順」の詳細のレーンの並び。レーンを開始の順に並べ、ピルに表示中の1本だけを開く。
// 開いたレーンは見出し・図・その直下の手元で、ほかはレーンの1行で、押すとピルの表示を替えて開く。
// 全部のレーンが決着してピルがどれも表示していないときは、どれも開かない。
// 押した1本だけを、ピルの表示を替えずに開く。

import type { ReactElement, ReactNode } from "react"

import { LANE_STATUS_LOOK } from "../../../../../domain/lane-view.ts"
import { Badge } from "../../../../ui/badge/badge.tsx"
import { ClickableCard } from "../../../../ui/clickable-card/clickable-card.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type {
  WorkStripLane,
  WorkStripLaneSection,
  WorkStripSectionEntry,
} from "./domain/lane-diagram.ts"
import { laneSectionOriginOf, MAIN_ROW_ID } from "./domain/lane-section.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import { handKeyOf } from "./domain/workflow-agent-hand.ts"
import { LaneMark } from "./lane-mark.tsx"
import { LaneRow, laneIdCharsOf } from "./lane-row.tsx"
import { OneRowDiagramView } from "./one-row-diagram-view.tsx"
import styles from "./work-strip.module.css"
import { WorkflowAgentHandBody } from "./workflow-agent-hand-body.tsx"

export function LaneDiagrams(props: {
  readonly sections: readonly WorkStripLaneSection[]
  readonly steps: WorkStripSteps
}): ReactElement {
  const rows = props.sections.flatMap((section) =>
    section.entries.map((entry) => (entry.kind === "main" ? entry.row : entry.lane.row)),
  )
  const idChars = laneIdCharsOf(rows)
  if (!props.sections.some((section) => section.head.kind === "carried")) {
    return (
      <>
        {props.sections
          .flatMap((section) => section.entries)
          .map((entry) => (
            <SectionEntry
              key={entryKeyOf(entry)}
              entry={entry}
              steps={props.steps}
              idChars={idChars}
            />
          ))}
      </>
    )
  }
  return (
    <>
      {props.sections.map((section) => {
        const origin = laneSectionOriginOf(section.head)
        return (
          <section
            key={
              section.head.kind === "carried"
                ? `carried-${String(section.head.originTurnId)}`
                : "own"
            }
            aria-label={section.head.heading}
            className={styles["work-strip-lane-section"]}
            data-section={section.head.kind}
          >
            <span className={styles["work-strip-lane-section-head"]}>
              <Text element="span" size="label" tone="ink" weight="semibold" className="">
                {section.head.heading}
              </Text>
              {origin !== "" && (
                <Text
                  element="span"
                  size="label"
                  tone="ink-quiet"
                  weight="normal"
                  className={styles["work-strip-lane-section-origin"]}
                >
                  {origin}
                </Text>
              )}
            </span>
            {section.entries.map((entry) => (
              <SectionEntry
                key={entryKeyOf(entry)}
                entry={entry}
                steps={props.steps}
                idChars={idChars}
              />
            ))}
          </section>
        )
      })}
    </>
  )
}

function entryKeyOf(entry: WorkStripSectionEntry): string {
  return entry.kind === "main" ? MAIN_ROW_ID : entry.lane.taskId
}

function SectionEntry(props: {
  readonly entry: WorkStripSectionEntry
  readonly steps: WorkStripSteps
  readonly idChars: number
}): ReactElement {
  const { entry, steps, idChars } = props
  if (entry.kind === "lane") {
    return <LaneItem lane={entry.lane} steps={steps} idChars={idChars} />
  }
  return (
    <div className={styles["workflow-diagram-folded"]} data-lane={MAIN_ROW_ID} data-main-row="true">
      <ClickableCard
        label={`${MAIN_ROW_ID} ${entry.row.title}${entry.shown ? "（ピルに表示中）" : ""}`}
        tone="plain"
        onClick={() => {
          steps.onPickLane(MAIN_ROW_ID)
        }}
        className=""
      >
        <LaneRow row={entry.row} idChars={idChars} />
      </ClickableCard>
    </div>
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
