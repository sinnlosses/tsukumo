// ステップの本文の描き方。中間レポートを1行に畳んだ形（`FoldedStep`）と、中間・最終の開いた本文（`StepReport`）。

import { useState, type ReactElement } from "react"

import type { ReportTask } from "../../../../../../shared/report/report-task.ts"
import { formatMeasured } from "../../../../../../shared/utils/elapsed-time.ts"
import { withoutPhaseTimes } from "../../../../../domain/main-view/main-view-report-body.ts"
import {
  isInterimStep,
  type MainViewLaneMark,
  type MainViewStep,
  type MainViewStepBody,
} from "../../../../../domain/main-view/main-view-shape.ts"
import { Report } from "../../../../../features/report/report.tsx"
import { usePhoneWidth } from "../../../../../hooks/use-phone-width.ts"
import { Disclosure } from "../../../../ui/disclosure/disclosure.tsx"
import { REPORT_STEP_ATTRIBUTE } from "../../domain/outline-report-head.ts"
import { stepMarkOf } from "./domain/reading-mark.ts"
import { ExpandableHead } from "./expandable-head.tsx"
import { useFavorVisibility } from "./hooks/use-favor-visibility.ts"
import styles from "./main-view.module.css"
import { ReportHead, type ReportLabel } from "./report-head.tsx"
import { InterimStepFace } from "./step-face.tsx"

/** `Report` が本文の根に重ねる class（ポンの演出と、ステップ末尾の余白の打ち消しが指す綴り）。 */
const REPORT_CLASS_NAMES = {
  revealClassName: styles["draft-pop"],
  blockClassName: styles["detail-block"],
}

type FoldedStepProps = {
  readonly step: MainViewStep
  readonly turnId: number
  readonly hasInterimReport: boolean
}

/** 中間レポートを `<summary>` の1行に畳める形。既定は開いている。 */
export function FoldedStep(props: FoldedStepProps): ReactElement {
  const [open, setOpen] = useState(true)
  return (
    <InterimStepFace lane={laneOf(props.step.body)}>
      <Disclosure
        open={open}
        onToggle={(event) => {
          setOpen(event.currentTarget.open)
        }}
        gap="block"
        summarySize="label"
        className={`${styles["main-step"]} ${styles["is-interim"]}`}
        summaryClassName={styles["step-heading"]}
        attributes={{ [REPORT_STEP_ATTRIBUTE]: "", ...stepMarkOf(props.turnId, props.step) }}
        summary={<InterimSummary body={props.step.body} />}
      >
        <StepReport
          step={props.step}
          turnId={props.turnId}
          reveal={false}
          latest={false}
          hasInterimReport={props.hasInterimReport}
          folded
        />
      </Disclosure>
    </InterimStepFace>
  )
}

type StepReportProps = {
  readonly step: MainViewStep
  readonly turnId: number
  readonly reveal: boolean
  readonly latest: boolean
  readonly hasInterimReport: boolean
  readonly folded: boolean
}

export function StepReport(props: StepReportProps): ReactElement | undefined {
  const { step } = props
  const phoneWidth = usePhoneWidth()
  const favorRef = useFavorVisibility()
  // 押せるお願いの選択肢は、最新のやり取りの最終レポートだけが持つ。
  const replyable = props.latest
  if (step.body.kind !== "text") {
    return undefined
  }
  // 最新のやり取りの所要時間は「手順」の一覧の末尾が持つ
  const body = props.latest
    ? { ...step.body, report: withoutPhaseTimes(step.body.report) }
    : step.body
  const label = reportLabel(step, step.body.task, props.hasInterimReport, props.folded)
  const head = (
    <ReportHead
      label={label}
      task={step.body.task}
      phase={props.folded ? { kind: "none" } : step.body.finishedPhase}
      latest={props.latest}
    />
  )
  return (
    <>
      {step.mark === "final" ? (
        <ExpandableHead
          body={body}
          turnId={props.turnId}
          head={head}
          reportClassNames={REPORT_CLASS_NAMES}
        />
      ) : (
        head
      )}
      <Report
        body={body.report}
        reveal={props.reveal}
        turnId={props.turnId}
        className=""
        outcome={body.task.kind === "task" ? body.task.outcome : undefined}
        favorPressable={replyable}
        favorMark={phoneWidth ? "inline" : "none"}
        favorRef={replyable && !phoneWidth ? favorRef : undefined}
        {...REPORT_CLASS_NAMES}
      />
    </>
  )
}

/**
 * タスク見出し行の頭に置くラベル。
 * 畳んだ中間レポートは `<summary>` がラベルを持つので置かない。
 * 最終レポートのラベルは、中間レポートのあるやり取りか、`task` があるときだけ。
 */
function reportLabel(
  step: MainViewStep,
  task: ReportTask,
  hasInterimReport: boolean,
  folded: boolean,
): ReportLabel {
  if (isInterimStep(step)) {
    return folded ? "none" : "interim"
  }
  return step.mark === "final" && (hasInterimReport || task.kind === "task") ? "final" : "none"
}

function laneOf(body: MainViewStepBody): MainViewLaneMark | undefined {
  return body.kind === "text" && body.finishedPhase.kind === "phase"
    ? body.finishedPhase.lane
    : undefined
}

/**
 * 畳んだ中間レポートの `<summary>` の中身。
 * 済んだフェーズは、印・「n/N 名前」・飛ばしたか・所要（右寄せ）の1行。先頭行が無ければラベルだけ。
 */
function InterimSummary(props: { readonly body: MainViewStepBody }): ReactElement {
  const { body } = props
  if (body.kind === "none" || body.firstLine === "") {
    return <>中間レポート</>
  }
  if (body.finishedPhase.kind !== "phase") {
    return <>{body.firstLine}</>
  }
  const { skipped, duration, lane } = body.finishedPhase
  return (
    <>
      <span aria-hidden="true">{skipped ? "－" : "✓"}</span>{" "}
      {lane !== undefined && (
        <>
          <span className={styles["lane-task-id"]}>{lane.taskId}</span> ·{" "}
        </>
      )}
      {body.firstLine}
      <span className={styles["step-heading-time"]}>
        {skipped ? " 飛ばした" : ""} 所要 {formatMeasured(duration)}
      </span>
    </>
  )
}
