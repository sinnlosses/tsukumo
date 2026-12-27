// 進み具合のプログレスバーの器。上段と下段、手順の口、下端に沿う区間の下線と、押すと開く依頼の手順の一覧。
// 広い画面と狭い画面の頭が同じ器を使い、違うのは「手順」の口の開き先（`WorkStripStepsOpener`）。
//
// `aria-live` は付けない。

import type { ReactElement, Ref, RefObject } from "react"

import { CurrentWorkList } from "../../../../../features/current-work/current-work-list.tsx"
import type { CurrentWork } from "../../../../../features/current-work/use-current-work.ts"
import { Badge } from "../../../../ui/badge/badge.tsx"
import { BottomSheet } from "../../../../ui/bottom-sheet/bottom-sheet.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { ChevronRightIcon } from "../../../../ui/icon/icon.tsx"
import { Popover } from "../../../../ui/popover/popover.tsx"
import { StatusDot } from "../../../../ui/status-dot/status-dot.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { stripFaceOf } from "./domain/strip-face.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import type { WorkStripNow } from "./hooks/use-work-strip-now.ts"
import type { WorkStripPhaseDetail } from "./hooks/use-work-strip-phase-detail.ts"
import type { WorkStripSegmentsModel } from "./hooks/use-work-strip-segment-list.ts"
import type { WorkStripStepsPop } from "./hooks/use-work-strip-steps-pop.ts"
import type { WorkStripModel } from "./hooks/use-work-strip.ts"
import { SegmentTrack } from "./segment-track.tsx"
import { StepsList, WorkStripPhaseTimes } from "./steps-list.tsx"
import { StripRowSet } from "./strip-row-set.tsx"
import styles from "./work-strip.module.css"

/** 「手順」の口が開く全体の詳細の id。 */
const STEPS_ID = "work-strip-steps"

/** 「手順」の口が開く面の読み上げの名前。 */
const STEPS_LABEL = "依頼の手順"

/** 「手順」の口の赤い点の読み上げの名前。 */
const FAILED_AGENT_LABEL = "失敗したエージェントがある"

/** 「手順」の口の字。 */
const STEPS_TOGGLE_LABEL = "手順"

/**
 * 「手順」の口の開き先。広い画面は帯の下に重なる面（`popover`）、狭い画面は下から上がる板と「いまの作業」の一覧（`sheet`）。
 * `sheet` の `boundaryRef` は帯の箱に結び、その外を押すと板を閉じる。
 */
export type WorkStripStepsOpener =
  | { readonly kind: "popover"; readonly pop: WorkStripStepsPop }
  | {
      readonly kind: "sheet"
      readonly work: CurrentWork
      readonly boundaryRef: RefObject<HTMLElement | null>
    }

export function PresentationalWorkStrip(props: {
  readonly strip: WorkStripModel
  readonly now: WorkStripNow
  readonly track: WorkStripSegmentsModel
  readonly phaseDetail: WorkStripPhaseDetail
  readonly stepsOpener: WorkStripStepsOpener
}): ReactElement | undefined {
  const { strip, now, track, phaseDetail, stepsOpener } = props

  if (strip.kind === "none") {
    return undefined
  }

  return (
    <section
      aria-label="進み具合"
      className={styles["work-strip"]}
      data-work-strip={strip.kind}
      data-result={strip.result}
      data-steps-opener={stepsOpener.kind}
      data-lanes={strip.lanePick.kind === "lanes" ? "true" : undefined}
      ref={stepsOpener.kind === "sheet" ? stepsOpener.boundaryRef : undefined}
    >
      <StripRowSet
        face={stripFaceOf({
          strip,
          now,
          position: track.kind === "shown" ? track.position : { kind: "none" },
          opener: stepsOpener.kind,
        })}
        result={strip.result}
        lanePick={strip.lanePick}
        now={now}
        readingLabel={strip.readingLabel}
        opener={stepsOpener.kind}
      />
      {stepsOpener.kind === "popover" ? (
        <>
          <StepsToggle
            steps={strip.steps}
            open={strip.steps.list.kind === "open"}
            iconOnly={false}
            toggleRef={stepsOpener.pop.toggleRef}
            onToggle={strip.steps.onToggle}
          />
          <Popover
            open={strip.steps.list.kind === "open"}
            anchorRef={stepsOpener.pop.toggleRef}
            ariaLabel={STEPS_LABEL}
            width={stepsOpener.pop.place.width}
            placement={{
              kind: "at",
              left: stepsOpener.pop.place.left,
              top: stepsOpener.pop.place.top,
            }}
            onClose={stepsOpener.pop.onClose}
            keepsOpenAt={isInLaneTabs}
            className=""
          >
            {strip.steps.list.kind === "open" && (
              <StepsList id={STEPS_ID} steps={strip.steps} landing={strip.steps.list.landing} />
            )}
          </Popover>
        </>
      ) : (
        <StepsSheet
          steps={strip.steps}
          work={stepsOpener.work}
          countsPhases={strip.lanePick.kind === "lanes"}
        />
      )}
      {track.kind === "shown" && (
        <SegmentTrack
          track={track}
          phaseDetail={phaseDetail}
          pressable={stepsOpener.kind === "popover"}
        />
      )}
    </section>
  )
}

/** レーンのタブは「手順」の面の外にあるが、押しても面を開いたままにして、面の中身だけを替える。 */
function isInLaneTabs(target: Element): boolean {
  return target.closest(`.${styles["work-strip-lane-tab-list"]}`) !== null
}

/** 狭い画面の「手順」の口と、押すと下から上がる板の中の「いまの作業」の一覧。`countsPhases` は板の頭にレーンの数の札を出す。 */
function StepsSheet(props: {
  readonly steps: WorkStripSteps
  readonly work: CurrentWork
  readonly countsPhases: boolean
}): ReactElement {
  const { work } = props
  // 預け先はここで分解して受ける（`work.toggleRef` の形のまま `ref` に渡すと `react(refs)` が落ちる）。
  const { toggleRef } = work
  return (
    <>
      <StepsToggle
        steps={props.steps}
        open={work.open}
        iconOnly
        toggleRef={toggleRef}
        onToggle={work.onToggle}
      />
      <BottomSheet
        open={work.open}
        contentKey="steps"
        ariaLabel={STEPS_LABEL}
        onClose={work.onClose}
        header={
          <>
            <Text
              element="span"
              size="subheading"
              tone="ink"
              weight="bold"
              className={styles["work-strip-sheet-title"]}
            >
              {STEPS_LABEL}
            </Text>
            {props.countsPhases && (
              <Badge tone="neutral" className="">
                {props.steps.phaseCountLabel}
              </Badge>
            )}
          </>
        }
        footer={{ kind: "none" }}
      >
        <CurrentWorkList id={STEPS_ID} work={work} className={styles["work-strip-sheet-list"]} />
        <WorkStripPhaseTimes phaseTimes={props.steps.phaseTimes} />
      </BottomSheet>
    </>
  )
}

/** 「手順」の口。山形は閉じていれば下、開いていれば上を向く。`iconOnly` は字を出さず、読み上げの名前に回す。 */
function StepsToggle(props: {
  readonly steps: WorkStripSteps
  readonly open: boolean
  readonly iconOnly: boolean
  readonly toggleRef: Ref<HTMLButtonElement>
  readonly onToggle: () => void
}): ReactElement {
  const { open, iconOnly } = props
  const failed = props.steps.hasFailedAgent ? `、${FAILED_AGENT_LABEL}` : ""
  return (
    <Button
      variant="secondary"
      size="secondary"
      pressed="none"
      disabled={false}
      {...(props.steps.hasFailedAgent || iconOnly
        ? { ariaLabel: `${STEPS_TOGGLE_LABEL}${failed}` }
        : {})}
      disclosure={{
        kind: "popover",
        popup: "none",
        ref: props.toggleRef,
        expanded: open,
        controls: STEPS_ID,
      }}
      className={styles["work-strip-toggle"]}
      onClick={props.onToggle}
    >
      {props.steps.hasFailedAgent && <StatusDot tone="ng" label={FAILED_AGENT_LABEL} />}
      {!iconOnly && STEPS_TOGGLE_LABEL}
      <span
        aria-hidden="true"
        className={styles["work-strip-toggle-mark"]}
        data-open={String(open)}
      >
        <ChevronRightIcon />
      </span>
    </Button>
  )
}
