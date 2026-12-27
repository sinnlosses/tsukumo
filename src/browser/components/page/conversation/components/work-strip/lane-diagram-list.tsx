// 「手順」の面のレーンの並び。区分ごとに「メイン」とレーンの行を並べ、開いた1つだけを頭と工程表にする。

import type { ReactElement } from "react"

import type { LaneTaskId } from "../../../../../../shared/session/lane.ts"
import { RowButton } from "../../../../ui/row-button/row-button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { LANE_STATUS_LOOK } from "../../domain/lane-view.ts"
import { MAIN_SHEET, type SheetOwner } from "../../stores/work-strip-step-list.ts"
import type {
  WorkStripLaneDiagrams,
  WorkStripLaneSection,
  WorkStripSectionEntry,
} from "./domain/lane-diagram.ts"
import type { LaneRowModel } from "./domain/lane-row.ts"
import { laneSectionOriginOf, MAIN_ROW_ID } from "./domain/lane-section.ts"
import type { ProcessSheet } from "./domain/process-sheet.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import { LaneRow, laneIdCharsOf } from "./lane-row.tsx"
import { ProcessSheetBoard } from "./process-sheet.tsx"
import styles from "./work-strip.module.css"

/** 畳んだ行を押したとき。`taskId` は押した行、`owner` はその行の工程表の持ち主。 */
type OnOpen = (taskId: LaneTaskId, owner: SheetOwner) => void

export function LaneDiagrams(props: {
  readonly diagrams: WorkStripLaneDiagrams
  readonly steps: WorkStripSteps
  /** 開いた「メイン」の頭の右端に依頼全体の経過を出すか（「メインの工程」の行が無いとき）。 */
  readonly showsElapsed: boolean
  readonly onOpen: OnOpen
}): ReactElement {
  const { sections } = props.diagrams
  const idChars = laneIdCharsOf(sections.flatMap((section) => section.entries.map(rowOf)))
  const entriesOf = (section: WorkStripLaneSection): readonly ReactElement[] =>
    section.entries.map((entry) => (
      <SectionEntry
        key={rowOf(entry).taskId}
        entry={entry}
        steps={props.steps}
        showsElapsed={props.showsElapsed}
        idChars={idChars}
        onOpen={props.onOpen}
      />
    ))
  if (!sections.some((section) => section.head.kind === "carried")) {
    return <>{sections.flatMap(entriesOf)}</>
  }
  return (
    <>
      {sections.map((section) => {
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
              <Text
                element="span"
                size="label"
                tone="ink"
                weight="semibold"
                className={styles["work-strip-lane-section-name"]}
              >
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
            {entriesOf(section)}
          </section>
        )
      })}
    </>
  )
}

function rowOf(entry: WorkStripSectionEntry): LaneRowModel {
  return entry.kind === "main" ? entry.row : entry.lane.row
}

function SectionEntry(props: {
  readonly entry: WorkStripSectionEntry
  readonly steps: WorkStripSteps
  readonly showsElapsed: boolean
  readonly idChars: number
  readonly onOpen: OnOpen
}): ReactElement {
  const { entry } = props
  const row = rowOf(entry)
  const main = entry.kind === "main"
  const { view } = main ? entry : entry.lane
  if (view.kind === "open") {
    return (
      <OpenLane
        row={row}
        sheet={view.sheet}
        steps={props.steps}
        elapsedLabel={main && props.showsElapsed ? props.steps.elapsedLabel : ""}
      />
    )
  }
  const name = `${row.taskId} ${row.title}`
  return (
    <RowButton
      className={styles["work-strip-lane-press"]}
      hover="self"
      ariaLabel={main ? name : `${name}、${LANE_STATUS_LOOK[row.status].label}`}
      attributes={laneAttributesOf(row.taskId)}
      onClick={() => {
        props.onOpen(row.taskId, main ? MAIN_SHEET : { kind: "lane", run: entry.lane.run })
      }}
    >
      <LaneRow row={row} idChars={props.idChars} />
    </RowButton>
  )
}

function laneAttributesOf(taskId: LaneTaskId): Readonly<Record<`data-${string}`, string>> {
  return {
    "data-lane": taskId,
    ...(taskId === MAIN_ROW_ID ? { "data-main-row": "true" } : {}),
  }
}

function OpenLane(props: {
  readonly row: LaneRowModel
  readonly sheet: ProcessSheet
  readonly steps: WorkStripSteps
  /** 頭の右端の経過。出さないときは空。 */
  readonly elapsedLabel: string
}): ReactElement {
  const { row } = props
  return (
    <section
      aria-label={`${row.taskId} の工程表`}
      className={styles["work-strip-lane-open"]}
      {...laneAttributesOf(row.taskId)}
      data-open-lane="true"
    >
      <span className={styles["work-strip-lane-head"]}>
        <Text
          element="span"
          size="label"
          tone="ink"
          weight="bold"
          className={styles["work-strip-lane-id"]}
        >
          {row.taskId}
        </Text>
        <Text
          element="span"
          size="secondary"
          tone="ink"
          weight="bold"
          className={styles["work-strip-lane-name"]}
        >
          {row.title}
        </Text>
        {props.elapsedLabel !== "" && (
          <Text
            element="span"
            size="label"
            tone="ink-quiet"
            weight="normal"
            className={styles["work-strip-lane-elapsed"]}
          >
            {props.elapsedLabel}
          </Text>
        )}
      </span>
      <ProcessSheetBoard sheet={props.sheet} steps={props.steps} />
    </section>
  )
}
