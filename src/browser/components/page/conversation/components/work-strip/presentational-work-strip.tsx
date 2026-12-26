// 進み具合のプログレスバーの器。状態の印・見出し・一文・位置・経過・手順の口の1行と、その下端に沿う区間の下線と、押すと開く依頼の手順の一覧。
// 広い画面と狭い画面の頭が同じ器を使い、違うのは「手順」の口の開き先（`WorkStripStepsOpener`）だけ。狭い幅で落とす要素は CSS の `@media` が決める。
//
// `aria-live` は付けない。

import clsx from "clsx"
import type { ReactElement, Ref, RefObject } from "react"

import { remainingEstimateTextOf } from "../../../../../../shared/session/remaining-estimate.ts"
import type { WorkStripMark } from "../../../../../../shared/session/work-strip-mark.ts"
import type { WorkStripResult } from "../../../../../../shared/session/work-strip-status.ts"
import { CurrentWorkList } from "../../../../../features/current-work/current-work-list.tsx"
import type { CurrentWork } from "../../../../../features/current-work/use-current-work.ts"
import { Badge } from "../../../../ui/badge/badge.tsx"
import { BottomSheet } from "../../../../ui/bottom-sheet/bottom-sheet.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import {
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  PencilIcon,
  ReadIcon,
  RunIcon,
} from "../../../../ui/icon/icon.tsx"
import { Popover } from "../../../../ui/popover/popover.tsx"
import { StatusDot } from "../../../../ui/status-dot/status-dot.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import {
  nowStepKeyOf,
  targetPartsOf,
  type Doing,
  type NowStepToolKind,
} from "./domain/now-step-statement.ts"
import type { WorkStripSteps } from "./domain/work-strip-step-list.ts"
import type { WorkStripNow } from "./hooks/use-work-strip-now.ts"
import type { WorkStripPhaseDetail } from "./hooks/use-work-strip-phase-detail.ts"
import type { WorkStripSegmentsModel } from "./hooks/use-work-strip-segment-list.ts"
import type { WorkStripStepsPop } from "./hooks/use-work-strip-steps-pop.ts"
import type { WorkStripModel } from "./hooks/use-work-strip.ts"
import { LanePickMenu } from "./lane-pick-menu.tsx"
import { PhaseDetailBody } from "./phase-detail-body.tsx"
import { StepsList, WorkStripPhaseTimes } from "./steps-list.tsx"
import styles from "./work-strip.module.css"

/** 「手順」の口が開く全体の詳細の id。 */
const STEPS_ID = "work-strip-steps"

/** 「手順」の口が開く面の読み上げの名前。 */
const STEPS_LABEL = "依頼の手順"

/** 区間が開く面の、まだ区間を選んでいないときの読み上げの名前。 */
const PHASE_DETAIL_LABEL = "フェーズの詳細"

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
      <div className={styles["work-strip-line"]}>
        <StateMark result={strip.result} mark={strip.mark} />
        {strip.lanePick.kind === "lanes" && (
          <>
            <LanePickMenu
              pick={strip.lanePick}
              presentation={stepsOpener.kind === "sheet" ? "bottom-sheet" : "popover"}
            />
            <span aria-hidden="true" className={styles["work-strip-lane-rule"]} />
          </>
        )}
        <Text
          element="span"
          size="secondary"
          tone={strip.result === "awaiting-answer" ? "state-warn" : "ink"}
          weight="bold"
          className={styles["work-strip-head"]}
        >
          <span className={styles["work-strip-phone-text"]}>
            {strip.shortHeadLabel === strip.headLabel ? (
              strip.headLabel
            ) : (
              <>
                <span className={styles["work-strip-word-long"]}>{strip.headLabel}</span>
                <span className={styles["work-strip-word-short"]}>{strip.shortHeadLabel}</span>
              </>
            )}
          </span>
        </Text>
        {(strip.statement !== "" || now.kind === "shown") && (
          <span aria-hidden="true" className={styles["work-strip-rule"]} />
        )}
        {now.kind === "shown" ? (
          <NowStatement now={now} />
        ) : (
          <Text
            element="span"
            size="secondary"
            tone={strip.statementTone === "ng" ? "state-ng" : "ink-quiet"}
            weight="inherit"
            className={styles["work-strip-statement"]}
          >
            {strip.statement}
          </Text>
        )}
        {strip.readingLabel !== "" && (
          <Text
            element="span"
            size="secondary"
            tone="ink-quiet"
            weight="inherit"
            className={styles["work-strip-reading"]}
          >
            {strip.readingLabel}
          </Text>
        )}
        {track.kind === "shown" && track.position.kind === "shown" && (
          <span className={styles["work-strip-position"]}>{track.position.text}</span>
        )}
        {strip.estimate.kind === "shown" && (
          <Text
            element="span"
            size="label"
            tone="ink-quiet"
            weight="inherit"
            className={styles["work-strip-eta"]}
          >
            {remainingEstimateTextOf(strip.estimate)}
          </Text>
        )}
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["work-strip-elapsed"]}
        >
          <span className={styles["work-strip-phone-text"]}>{strip.steps.elapsedLabel}</span>
        </Text>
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
            iconOnly={strip.lanePick.kind === "lanes"}
          />
        )}
        {track.kind === "shown" && (
          <SegmentTrack
            track={track}
            phaseDetail={phaseDetail}
            pressable={stepsOpener.kind === "popover"}
          />
        )}
      </div>
    </section>
  )
}

/**
 * いまの手順の一文。手順が替わるあいだは、抜ける文と入る文を同じ1マスに重ね、上へ抜けて下から入れる。
 * 抜ける文の動きが終わったら `onLeft` で消す。
 */
function NowStatement(props: {
  readonly now: Extract<WorkStripNow, { readonly kind: "shown" }>
}): ReactElement {
  const { now } = props
  return (
    <span className={styles["work-strip-now"]} data-work-strip-now="">
      {now.leaving.kind === "statement" && (
        <NowSentence
          statement={now.leaving.statement}
          motion="leaving"
          onAnimationEnd={now.onLeft}
          key={`leaving:${nowStepKeyOf(now.leaving.statement)}`}
        />
      )}
      <NowSentence
        statement={now.statement}
        motion={now.leaving.kind === "statement" ? "entering" : "still"}
        key={now.key}
      />
    </span>
  )
}

function ToolKindMark(props: { readonly kind: NowStepToolKind }): ReactElement {
  switch (props.kind) {
    case "write":
      return <ToolKindFrame label="書き換え" icon={<PencilIcon />} />
    case "read":
      return <ToolKindFrame label="読み取り" icon={<ReadIcon />} />
    case "run":
      return <ToolKindFrame label="実行" icon={<RunIcon />} />
    default:
      return props.kind satisfies never
  }
}

function ToolKindFrame(props: {
  readonly label: string
  readonly icon: ReactElement
}): ReactElement {
  return (
    <span
      className={styles["work-strip-now-kind"]}
      role="img"
      aria-label={props.label}
      title={props.label}
    >
      {props.icon}
    </span>
  )
}

function NowSentence(props: {
  readonly statement: Doing
  readonly motion: "still" | "entering" | "leaving"
  readonly onAnimationEnd?: () => void
}): ReactElement {
  const { statement, motion } = props
  const { head, tail } = targetPartsOf(statement.target, statement.mono)
  return (
    <span
      className={styles["work-strip-now-sentence"]}
      data-motion={motion}
      aria-hidden={motion === "leaving" ? "true" : undefined}
      title={statement.retryDetail === "" ? undefined : statement.retryDetail}
      onAnimationEnd={props.onAnimationEnd}
    >
      {statement.toolKind !== undefined && <ToolKindMark kind={statement.toolKind} />}
      {statement.target !== "" && (
        <span
          className={clsx(
            styles["work-strip-now-target"],
            statement.mono && styles["is-mono"],
            tail !== "" && !head.endsWith("/") && styles["is-spaced"],
          )}
        >
          <Text
            element="span"
            size="label"
            tone="ink"
            weight="inherit"
            className={styles["work-strip-now-head"]}
          >
            {head}
          </Text>
          {tail !== "" && (
            <Text
              element="span"
              size="label"
              tone="ink"
              weight="inherit"
              className={styles["work-strip-now-fixed"]}
            >
              {tail}
            </Text>
          )}
        </span>
      )}
      {statement.particle !== "" && (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["work-strip-now-fixed"]}
        >
          {statement.particle}
        </Text>
      )}
      {statement.verb !== "" && (
        <Text
          element="span"
          size="secondary"
          tone="ink"
          weight="semibold"
          className={styles["work-strip-now-fixed"]}
        >
          {statement.verb}
        </Text>
      )}
      {statement.elapsed !== "" && (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["work-strip-now-elapsed"]}
        >
          {statement.elapsed}
        </Text>
      )}
      {statement.aside !== "" && (
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["work-strip-now-aside"]}
        >
          {statement.aside}
        </Text>
      )}
    </span>
  )
}

/**
 * 状態の印。見出しの左端が状態で動かないよう、印は点・四角・✕・チェックのどれも同じ 16px の箱に収める。
 * 状態は右の見出しが字で言うので、印は読み上げない。
 */
function StateMark(props: {
  readonly result: WorkStripResult
  readonly mark: WorkStripMark
}): ReactElement {
  return (
    <span
      className={styles["work-strip-mark-box"]}
      data-result={props.result}
      data-mark={props.mark}
      aria-hidden="true"
    >
      {props.mark === "dot" && <span className={styles["work-strip-dot"]} />}
      {props.mark === "square" && <span className={styles["work-strip-square"]} />}
      {props.mark === "cross" && <CloseIcon />}
      {props.mark === "check" && <CheckIcon />}
    </span>
  )
}

/**
 * 帯の下端に沿う、フェーズを等分した区間の並び。区間はそれぞれボタンで、名前は読み上げと `title` で持つ。
 * 押すとその区間の下にフェーズの詳細が重なって出る。面は最後に押した区間を口にする。
 * `pressable` でないとき（狭い画面）は押せない飾りの線だけを描く。
 */
function SegmentTrack(props: {
  readonly track: Extract<WorkStripSegmentsModel, { readonly kind: "shown" }>
  readonly phaseDetail: WorkStripPhaseDetail
  readonly pressable: boolean
}): ReactElement {
  const { track, phaseDetail } = props
  const { popup, place, anchorRef, onSegmentPress } = phaseDetail
  const settle = track.settle === "open" ? undefined : track.settle
  if (!props.pressable) {
    return (
      <ol aria-hidden="true" className={styles["work-strip-segment-list"]} data-settle={settle}>
        {track.segments.map((segment) => (
          <li key={segment.key}>
            <span
              className={styles["work-strip-segment"]}
              data-segment-key={segment.key}
              data-segment-state={segment.state}
              data-unseen={segment.unseen ? "true" : undefined}
              data-landing={segment.landing ? "true" : undefined}
              onAnimationEnd={() => {
                track.onLanded(segment.key)
              }}
            >
              <span className={styles["work-strip-segment-line"]} />
            </span>
          </li>
        ))}
      </ol>
    )
  }
  return (
    <>
      <ol className={styles["work-strip-segment-list"]} data-settle={settle}>
        {track.segments.map((segment) => (
          <li key={segment.key}>
            <button
              type="button"
              className={styles["work-strip-segment"]}
              aria-label={segment.label}
              title={segment.label}
              aria-expanded={popup.kind === "open" && popup.segmentKey === segment.key}
              data-segment-key={segment.key}
              data-segment-state={segment.state}
              data-unseen={segment.unseen ? "true" : undefined}
              data-landing={segment.landing ? "true" : undefined}
              onClick={(event) => {
                onSegmentPress(segment.key, event.currentTarget)
              }}
              onAnimationEnd={() => {
                track.onLanded(segment.key)
              }}
            >
              <span aria-hidden="true" className={styles["work-strip-segment-line"]} />
            </button>
          </li>
        ))}
      </ol>
      <Popover
        open={popup.kind === "open"}
        anchorRef={anchorRef}
        ariaLabel={popup.kind === "open" ? `${popup.detail.name} の詳細` : PHASE_DETAIL_LABEL}
        width={place.width}
        placement={{ kind: "at", left: place.left, top: place.top }}
        onClose={phaseDetail.onClose}
        className=""
      >
        {popup.kind === "open" && <PhaseDetailBody detail={popup.detail} />}
      </Popover>
    </>
  )
}

/** 狭い画面の「手順」の口と、押すと下から上がる板の中の「いまの作業」の一覧。`iconOnly` は口を山形だけにする（レーンのある依頼）。 */
function StepsSheet(props: {
  readonly steps: WorkStripSteps
  readonly work: CurrentWork
  readonly iconOnly: boolean
}): ReactElement {
  const { work } = props
  // 預け先はここで分解して受ける（`work.toggleRef` の形のまま `ref` に渡すと `react(refs)` が落ちる）。
  const { toggleRef } = work
  return (
    <>
      <StepsToggle
        steps={props.steps}
        open={work.open}
        iconOnly={props.iconOnly}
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
            {props.iconOnly && (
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
