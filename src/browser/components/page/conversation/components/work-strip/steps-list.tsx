// 進み具合のプログレスバーの「手順」で開く、依頼全体の詳細の中身。
// レーンの無い依頼は工程表・バックグラウンドタスクの区画・所要時間の帯、レーンのある依頼はレーンの図とメインのフェーズの行を並べる。

import clsx from "clsx"
import type { KeyboardEvent, ReactElement, ReactNode } from "react"

import type { PhaseTimesView } from "../../../../../domain/report/report-phase-time.ts"
import { CurrentWorkBackground } from "../../../../../features/current-work/current-work-background.tsx"
import { CurrentWorkStepGroup } from "../../../../../features/current-work/current-work-step-group.tsx"
import {
  detailBlockClassName,
  phaseTimesClassName,
} from "../../../../../features/report/markdown.tsx"
import { PhaseTimeSummary } from "../../../../../features/report/report.tsx"
import { Badge } from "../../../../ui/badge/badge.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { Collapsible } from "../../../../ui/collapsible/collapsible.tsx"
import { KeyHint } from "../../../../ui/key-hint/key-hint.tsx"
import { Step, Stepper } from "../../../../ui/stepper/stepper.tsx"
import type { StepsLanding } from "../../stores/work-strip-step-list.ts"
import { type AgentKey, isSameAgent } from "./domain/process-sheet-hand.ts"
import type { ProcessSheet } from "./domain/process-sheet.ts"
import {
  openStageKeyOf,
  type StepsKey,
  stepsKeyHintOf,
  stepsKeyMoveOf,
} from "./domain/steps-key-move.ts"
import type { StepsPlanItem } from "./domain/steps-plan-card.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import { useStepsLanding } from "./hooks/use-steps-landing.ts"
import { LaneDiagrams } from "./lane-diagram-list.tsx"
import { ProcessSheetBoard } from "./process-sheet.tsx"
import styles from "./work-strip.module.css"

type PhaseItem = Extract<StepsPlanItem, { readonly kind: "phase" }>
type FoldItem = Exclude<StepsPlanItem, PhaseItem | { readonly kind: "lanes" }>

/**
 * フェーズの行が続く1まとまり（縦の `Stepper` 1本）か、そのあいだに挟まる畳みの行1つ。
 * `firstStep` は先頭の行の番号（0 始まり）。`afterLanes` はレーンの図で描いたフェーズのあとの並びで、今のフェーズが無ければ1行目から「これから」にする。
 */
type PlanRun =
  | {
      readonly kind: "phases"
      readonly key: string
      readonly items: readonly PhaseItem[]
      readonly firstStep: number
      readonly afterLanes: boolean
      /** レーンの群の1行の題（`firstStep - 1` の番号の位置に置く）。レーンのあとの並びだけが持ち、ほかは空。 */
      readonly laneLabel: string
    }
  | { readonly kind: "fold"; readonly key: string; readonly item: FoldItem }

export function WorkStripPhaseTimes(props: { readonly phaseTimes: PhaseTimesView }): ReactNode {
  if (props.phaseTimes.kind !== "times") return undefined
  return (
    <div className={clsx(detailBlockClassName, styles["work-strip-phase-times"])}>
      <div className={phaseTimesClassName("phase-times")}>
        <PhaseTimeSummary view={props.phaseTimes} />
      </div>
    </div>
  )
}

/**
 * 押すと開く依頼の全体の詳細。
 * 失敗した手順・フェーズを指して開いたときは、その行・区切りへ連れてくる。
 */
export function StepsList(props: {
  readonly id: string
  readonly steps: WorkStripSteps
  readonly landing: StepsLanding
}): ReactElement {
  const { steps } = props
  const sheet = steps.diagrams.kind === "sheet" ? steps.diagrams.sheet : undefined
  const { listRef, rememberRow, rememberStageMove } = useStepsLanding(
    props.landing,
    sheet === undefined ? undefined : openStageKeyOf(sheet),
  )
  // 押すと外れる口（畳んだ行・「ほか n 件」・「すべて見る」）にあったフォーカスが body へ落ちないよう、面の根へ移す。
  const landOnList = (open: () => void): void => {
    open()
    listRef.current?.focus({ preventScroll: true })
  }
  const foldedSteps: WorkStripSteps = {
    ...steps,
    onPickLane: (taskId) => {
      rememberRow(taskId)
      landOnList(() => {
        steps.onPickLane(taskId)
      })
    },
    onOpenRun: (run) => {
      landOnList(() => {
        steps.onOpenRun(run)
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
      onKeyDown={(event) => {
        applyStepsKey(event, steps, () => {
          rememberStageMove("key")
        })
      }}
    >
      <p className={styles["work-strip-steps-head"]}>
        {steps.diagrams.kind === "lanes" && <span>依頼の手順</span>}
      </p>
      {sheet !== undefined && (
        <>
          <ProcessSheetBoard
            sheet={sheet}
            steps={{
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
                if (isOnlyInCrew(sheet, { run, index })) {
                  landOnList(press)
                } else {
                  press()
                }
              },
              onExpandDone: () => {
                landOnList(steps.onExpandDone)
              },
              onUnfoldColumn: (scope, column) => {
                landOnList(() => {
                  steps.onUnfoldColumn(scope, column)
                })
              },
              onExpandHand: (key) => {
                landOnList(() => {
                  steps.onExpandHand(key)
                })
              },
            }}
          />
          <CurrentWorkBackground list={steps.backgroundList} runningMark="still" />
          <WorkStripPhaseTimes phaseTimes={steps.phaseTimes} />
        </>
      )}
      {steps.diagrams.kind === "lanes" && (
        <>
          <LaneDiagrams sections={steps.diagrams.sections} steps={foldedSteps} />
          <WorkStripPhaseTimes phaseTimes={steps.phaseTimes} />
          <CurrentWorkBackground list={steps.backgroundList} runningMark="still" />
          {runsOf(steps.card).map((run) => (
            <PlanRun key={run.key} run={run} steps={steps} />
          ))}
          {steps.rest.map((group) => (
            <CurrentWorkStepGroup key={group.key} group={group} runningMark="still" />
          ))}
        </>
      )}
      <p className={styles["work-strip-steps-keys"]}>
        <KeyHint keys={stepsKeyHintOf(steps.diagrams)} />
      </p>
    </div>
  )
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
  ArrowLeft: "left",
  ArrowRight: "right",
}

/** 面の根で受けた矢印キーを、開くレーン・手元の持ち主・開く行の移動へ写す。受けないキーと、中の口が受けたキーは何もしない。 */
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
  } else if (move.kind === "agent") {
    steps.onAgentPress(move.run, move.index)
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

function runsOf(card: readonly StepsPlanItem[]): readonly PlanRun[] {
  const runs: PlanRun[] = []
  for (const item of card) {
    const last = runs.at(-1)
    if (item.kind === "lanes") {
      const before = last?.kind === "phases" ? last.firstStep + last.items.length : 0
      runs.push({
        kind: "phases",
        key: "lanes",
        items: [],
        firstStep: before + 1,
        afterLanes: true,
        laneLabel: item.label,
      })
      continue
    }
    if (item.kind !== "phase") {
      runs.push({ kind: "fold", key: item.kind, item })
      continue
    }
    if (last?.kind === "phases") {
      runs[runs.length - 1] = { ...last, items: [...last.items, item] }
    } else {
      runs.push({
        kind: "phases",
        key: item.row.key,
        items: [item],
        firstStep: 0,
        afterLanes: false,
        laneLabel: "",
      })
    }
  }
  return runs.filter((run) => run.kind === "fold" || run.items.length > 0 || run.laneLabel !== "")
}

/**
 * 今のフェーズがあればその位置、無い並びでは最初の済みでない行の位置（全部済みなら行数）。
 * レーンのあとの並びが済みでない行で始まり今のフェーズが無いときは、今のフェーズはレーンにあるので、レーンの番号（並びの手前）を指す。
 */
function activeStepOf(run: Extract<PlanRun, { readonly kind: "phases" }>): number {
  const { items, firstStep } = run
  const current = items.findIndex(({ row }) => row.state === "current" || row.state === "asking")
  if (current >= 0) return firstStep + current
  const firstOpen = items.findIndex(({ row }) => row.state !== "done")
  if (items.length === 0) return firstStep - 1
  if (firstOpen < 0) return firstStep + items.length
  return run.afterLanes && firstOpen === 0 ? firstStep - 1 : firstStep + firstOpen
}

function PlanRun(props: { readonly run: PlanRun; readonly steps: WorkStripSteps }): ReactElement {
  const { run, steps } = props
  if (run.kind === "fold") {
    return <FoldRow item={run.item} onExpandDone={steps.onExpandDone} />
  }
  const activeStep = activeStepOf(run)
  return (
    <div className={styles["work-strip-plan"]}>
      <Stepper
        label="フェーズ"
        progress={{ kind: "progress", activeStep, emphasizeActive: true }}
        density="compact"
        textSize="secondary"
      >
        {run.laneLabel !== "" && <Step step={run.firstStep - 1} label={run.laneLabel} />}
        {run.items.map((item, position) => (
          <PhaseRow
            key={item.row.key}
            item={item}
            position={run.firstStep + position}
            onExpandSteps={steps.onExpandSteps}
          />
        ))}
      </Stepper>
    </div>
  )
}

function FoldRow(props: {
  readonly item: FoldItem
  readonly onExpandDone: () => void
}): ReactElement {
  const { item } = props
  if (item.kind === "done-fold") {
    return (
      <div className={styles["work-strip-plan-fold"]}>
        <Button
          variant="ghost"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["work-strip-plan-more"]}
          onClick={props.onExpandDone}
        >
          済んだ {String(item.count)} フェーズ{item.total === "" ? "" : ` ${item.total}`}
        </Button>
      </div>
    )
  }
  return (
    <p className={clsx(styles["work-strip-plan-fold"], styles["work-strip-plan-note"])}>
      ほか {String(item.count)} フェーズ
    </p>
  )
}

/** フェーズの行。名前・所要・答え待ちの札と、済んだフェーズのまとめ、その下の手順（済んだフェーズは畳み、今のフェーズは開く）。これからのフェーズは名前だけ。 */
function PhaseRow(props: {
  readonly item: PhaseItem
  readonly position: number
  readonly onExpandSteps: () => void
}): ReactElement {
  const { item, position, onExpandSteps } = props
  const { row, groups } = item
  return (
    <Step
      step={position}
      label={`${row.name}${row.skipped ? "（飛ばした）" : ""}`}
      end={
        <>
          {row.spanName !== "" && <span className={styles["work-strip-span"]}>{row.spanName}</span>}
          {row.parallelLabel !== "" && (
            <span className={styles["work-strip-span"]}>{row.parallelLabel}</span>
          )}
          {row.state === "asking" && (
            <Badge tone="warn" className="">
              答え待ち
            </Badge>
          )}
          {row.duration !== "" && (
            <span className={styles["work-strip-plan-time"]}>{row.duration}</span>
          )}
        </>
      }
    >
      <div
        className={styles["work-strip-plan-body"]}
        data-phase-indexes={String(row.phaseIndex)}
        data-phase-state={row.state}
        data-phase-skipped={row.skipped ? "true" : undefined}
      >
        {row.summary !== "" && <p className={styles["work-strip-plan-summary"]}>{row.summary}</p>}
        {row.stepCount > 0 && (
          <Collapsible
            key={String(item.open)}
            defaultOpen={item.open}
            textSize="label"
            trigger={`手順 ${String(row.stepCount)}`}
          >
            {groups.map((group) => (
              <CurrentWorkStepGroup key={group.key} group={group} runningMark="still" />
            ))}
            {item.hiddenStepCount > 0 && (
              <Button
                variant="ghost"
                size="label"
                pressed="none"
                disabled={false}
                disclosure={{ kind: "none" }}
                className={styles["work-strip-plan-more"]}
                onClick={onExpandSteps}
              >
                手順 {String(row.stepCount)}件をすべて見る
              </Button>
            )}
          </Collapsible>
        )}
      </div>
    </Step>
  )
}
