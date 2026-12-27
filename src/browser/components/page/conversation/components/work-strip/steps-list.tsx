// 進み具合のプログレスバーの「手順」で開く、依頼全体の詳細の中身。
// レーンの無い依頼は工程表、レーンのある依頼はレーンの並びとメインの工程の1行を頭に置き、バックグラウンドタスクの区画・所要時間の帯を続ける。

import clsx from "clsx"
import type { KeyboardEvent, ReactElement, ReactNode } from "react"

import type { PhaseTimesView } from "../../../../../domain/report/report-phase-time.ts"
import { CurrentWorkBackground } from "../../../../../features/current-work/current-work-background.tsx"
import {
  detailBlockClassName,
  phaseTimesClassName,
} from "../../../../../features/report/markdown.tsx"
import { PhaseTimeSummary } from "../../../../../features/report/report.tsx"
import { KeyHint } from "../../../../ui/key-hint/key-hint.tsx"
import type { StepsLanding } from "../../stores/work-strip-step-list.ts"
import { type AgentKey, isSameAgent } from "./domain/process-sheet-hand.ts"
import type { ProcessSheet } from "./domain/process-sheet.ts"
import {
  openStageKeyOf,
  type StepsKey,
  stepsKeyHintOf,
  stepsKeyMoveOf,
} from "./domain/steps-key-move.ts"
import type { WorkStripDiagrams, WorkStripSteps } from "./domain/work-strip-step-list.ts"
import { useStepsLanding } from "./hooks/use-steps-landing.ts"
import { LaneDiagrams } from "./lane-diagram-list.tsx"
import { MainLineRow } from "./main-line.tsx"
import { ProcessSheetBoard } from "./process-sheet.tsx"
import styles from "./work-strip.module.css"

/** 中身を置く器。広い画面の重なる面か、狭い画面の板。 */
export type StepsPlacement = "popover" | "sheet"

/**
 * 押すと開く依頼の全体の詳細。
 * 失敗した手順を指して開いたときは、その行へ連れてくる。
 * 板（`placement="sheet"`）ではキー操作の案内を出さず、レーンのある依頼の経過を工程表の側に出す。
 */
export function StepsList(props: {
  readonly id: string
  readonly steps: WorkStripSteps
  readonly landing: StepsLanding
  readonly placement: StepsPlacement
}): ReactElement {
  const { steps, placement } = props
  const { diagrams } = steps
  const sheet = openSheetOf(diagrams)
  const { listRef, rememberRow, rememberStageMove } = useStepsLanding(
    props.landing,
    sheet === undefined ? undefined : openStageKeyOf(sheet),
  )
  // 押すと外れる口（畳んだ行・「ほか n 件」・「すべて見る」）にあったフォーカスが body へ落ちないよう、面の根へ移す。
  const landOnList = (open: () => void): void => {
    open()
    listRef.current?.focus({ preventScroll: true })
  }
  const pressed: WorkStripSteps = {
    ...steps,
    onCloseStage: () => {
      rememberStageMove("press")
      steps.onCloseStage()
    },
    onAgentPress: (run, index) => {
      const press = (): void => {
        steps.onAgentPress(run, index)
      }
      // 担当が1つだけの行のバッジは、押すと1行の表示に替わって外れる。
      if (sheet !== undefined && isOnlyInCrew(sheet, { run, index })) {
        landOnList(press)
      } else {
        press()
      }
    },
    onExpandDone: () => {
      landOnList(steps.onExpandDone)
    },
    onUnfoldStage: (key) => {
      landOnList(() => {
        steps.onUnfoldStage(key)
      })
    },
    onExpandHand: (key) => {
      landOnList(() => {
        steps.onExpandHand(key)
      })
    },
  }
  return (
    <div
      ref={listRef}
      id={props.id}
      role="region"
      aria-label="依頼の手順"
      tabIndex={-1}
      className={styles["work-strip-steps"]}
      data-placement={placement}
      onKeyDown={(event) => {
        applyStepsKey(event, steps, () => {
          rememberStageMove("key")
        })
      }}
    >
      <p className={styles["work-strip-steps-head"]} />
      {diagrams.kind === "sheet" ? (
        <ProcessSheetBoard sheet={diagrams.sheet} steps={pressed} />
      ) : (
        <>
          <LaneDiagrams
            diagrams={diagrams}
            steps={pressed}
            showsElapsed={placement === "sheet" && diagrams.mainLine === undefined}
            onOpen={(taskId, owner) => {
              rememberRow(taskId)
              landOnList(() => {
                if (diagrams.press === "pick") {
                  steps.onPickLane(taskId)
                } else {
                  steps.onOpenSheet(owner)
                }
              })
            }}
          />
          {diagrams.mainLine !== undefined && (
            <MainLineRow
              line={diagrams.mainLine}
              steps={pressed}
              showsElapsed={placement === "sheet"}
            />
          )}
        </>
      )}
      <CurrentWorkBackground list={steps.backgroundList} />
      <WorkStripPhaseTimes phaseTimes={steps.phaseTimes} />
      {placement === "popover" && (
        <p className={styles["work-strip-steps-keys"]}>
          <KeyHint keys={stepsKeyHintOf(diagrams)} />
        </p>
      )}
    </div>
  )
}

function WorkStripPhaseTimes(props: { readonly phaseTimes: PhaseTimesView }): ReactNode {
  if (props.phaseTimes.kind !== "times") return undefined
  return (
    <div className={clsx(detailBlockClassName, styles["work-strip-phase-times"])}>
      <div className={phaseTimesClassName("phase-times")}>
        <PhaseTimeSummary view={props.phaseTimes} />
      </div>
    </div>
  )
}

/** 面に開いている工程表。レーンの並びでどれも開いていなければ無い。 */
function openSheetOf(diagrams: WorkStripDiagrams): ProcessSheet | undefined {
  if (diagrams.kind === "sheet") {
    return diagrams.sheet
  }
  return diagrams.sections
    .flatMap((section) => section.entries)
    .map((entry) => (entry.kind === "main" ? entry.view : entry.lane.view))
    .flatMap((view) => (view.kind === "open" ? [view.sheet] : []))
    .at(0)
}

function isOnlyInCrew(sheet: ProcessSheet, agent: AgentKey): boolean {
  return sheet.stages.some(({ body }) => {
    const [first, second] = body?.crew ?? []
    return first !== undefined && second === undefined && isSameAgent(first, agent)
  })
}

const STEPS_KEYS: Readonly<Record<string, StepsKey>> = {
  ArrowUp: "up",
  ArrowDown: "down",
}

/** 面の根で受けた矢印キーを、開くレーン・開く行の移動へ写す。受けないキーと、中の口が受けたキーは何もしない。 */
function applyStepsKey(
  event: KeyboardEvent<HTMLDivElement>,
  steps: WorkStripSteps,
  onStageMove: () => void,
): void {
  const key = STEPS_KEYS[event.key]
  if (
    key === undefined ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.shiftKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey
  ) {
    return
  }
  const move = stepsKeyMoveOf(steps.diagrams, key)
  if (move.kind === "ignored") {
    return
  }
  event.preventDefault()
  if (move.kind === "lane") {
    steps.onPickLane(move.taskId)
  } else if (move.kind === "stage") {
    onStageMove()
    if (move.unfoldsDone) {
      steps.onExpandDone()
    }
    steps.onOpenStage(move.key)
  } else if (move.kind === "home") {
    onStageMove()
    steps.onCloseStage()
  }
  event.currentTarget.focus({ preventScroll: true })
}
